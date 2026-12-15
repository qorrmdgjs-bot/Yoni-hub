import type { NextConfig } from "next";

if (process.env.VERCEL_ENV === 'production' &&
    (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
  throw new Error('Production requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY');
}

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;
