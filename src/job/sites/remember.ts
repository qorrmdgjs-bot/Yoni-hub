import type { JobPosting, SiteAdapterResult } from './types';

// 공개 검색이 기본이며 REMEMBER_AUTH_TOKEN이 있으면 개인화 검색을 시도한다.
const KEYWORDS = ['회계', '경영지원'];
const HEADERS_BASE = {
  accept: 'application/json, text/plain, */*',
  'content-type': 'application/json',
  referer: 'https://career.rememberapp.co.kr/',
  origin: 'https://career.rememberapp.co.kr',
};

interface Address {
  address_level1?: string;
  address_level2?: string;
}

interface RememberResponse {
  data?: RawPosting[];
  meta?: { logger_info?: { user_meta_data?: { user_id?: number | null } } };
}

interface RawPosting {
  id: number;
  title: string;
  organization?: { name?: string };
  addresses?: Address[];
  min_experience?: number | null;
  max_experience?: number | null;
  job_description?: string;
  qualifications?: string;
  introduction?: string;
  preferred_qualifications?: string;
  additional_information?: string;
  recruiting_process?: string;
  starts_at?: string;
  ends_at?: string | null;
}

export async function fetchPostings(): Promise<SiteAdapterResult> {
  const configured = process.env.REMEMBER_AUTH_TOKEN?.trim().replace(/^authorization:\s*/i, '');
  const token = configured?.match(/^(?:Token\s+token=)?([a-zA-Z0-9._~-]+)$/i)?.[1];
  let authorization = token ? `Token token=${token}` : undefined;
  const byId = new Map<string, JobPosting>();
  let publicSearch = !authorization;

  for (const kw of KEYWORDS) {
    const body = {
      search: {
        include_applied_job_posting: false,
        leader_position: false,
        organization_type: 'all',
        application_type: 'all',
        keywords: [kw],
      },
      sort: 'recommended',
      page: 1,
      per: 30,
      new_function_score: false,
      job_posting_list_ab_test: 'B',
    };

    const search = (auth?: string) => fetch('https://career-api.rememberapp.co.kr/job_postings/search', {
      method: 'POST',
      headers: auth ? { ...HEADERS_BASE, authorization: auth } : HEADERS_BASE,
      body: JSON.stringify(body),
    });

    let res = await search(authorization);
    if (authorization && (res.status === 401 || res.status === 403)) {
      authorization = undefined;
      publicSearch = true;
      res = await search();
    }
    if (res.status === 401 || res.status === 403) {
      return {
        postings: [...byId.values()],
        authFailed: true,
        authFailReason: `리멤버 공개 검색 거부 (HTTP ${res.status})`,
      };
    }
    if (!res.ok) throw new Error(`remember http ${res.status}`);

    const json = (await res.json()) as RememberResponse;
    if (!Array.isArray(json.data)) throw new Error('remember 응답에 공고 목록이 없음');

    // 만료된 토큰에도 200과 공개 공고가 온다. 로그인 여부는 검색 성공과 별개다.
    if (json.meta?.logger_info?.user_meta_data?.user_id == null) publicSearch = true;

    for (const raw of json.data) {
      const posting = toJobPosting(raw);
      if (posting) byId.set(posting.externalId, posting);
    }
  }

  return { postings: [...byId.values()], publicSearch };
}

function toJobPosting(raw: RawPosting): JobPosting | null {
  if (!raw?.id || !raw.title) return null;

  const location = (raw.addresses ?? [])
    .map((a) => [a.address_level1, a.address_level2].filter(Boolean).join(' '))
    .filter(Boolean)
    .join('; ') || null;

  const jdText = [
    raw.job_description,
    raw.qualifications,
    raw.introduction,
    raw.preferred_qualifications,
    raw.additional_information,
    raw.recruiting_process,
  ]
    .filter(Boolean)
    .join('\n');

  const isRegular = jdText.includes('정규직') ? true : /계약직|인턴/.test(jdText) ? false : null;

  return {
    sourceSite: 'remember',
    externalId: String(raw.id),
    title: raw.title,
    company: raw.organization?.name ?? '',
    location,
    employmentType: null,
    isRegular,
    careerMin: typeof raw.min_experience === 'number' ? raw.min_experience : null,
    careerMax: typeof raw.max_experience === 'number' ? raw.max_experience : null,
    careerText:
      typeof raw.min_experience === 'number' || typeof raw.max_experience === 'number'
        ? `${raw.min_experience ?? 0}~${raw.max_experience ?? '무관'}년`
        : null,
    jdText: jdText || null,
    perkHints: [],
    url: `https://career.rememberapp.co.kr/job/posting/${raw.id}`,
    postedAt: raw.starts_at ?? null,
    expiresAt: raw.ends_at ?? null,
    // 리멤버는 ends_at을 비워두기만 할 뿐 상시채용이라고 명시하지 않는다(58건 중 47건이
    // 빈 값). 상시채용인지 그냥 안 적은 건지 구분할 신호가 없어 제외하지 않는다.
    alwaysOpen: false,
  };
}
