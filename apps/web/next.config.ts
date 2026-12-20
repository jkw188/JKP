import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@jkp/contracts'],
  poweredByHeader: false,
  devIndicators: false,
  async rewrites() {
    const api = (process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:24000').replace(/\/$/, '');
    return [
      { source: '/api/auth/:action(register|login|me|session|logout)', destination: `${api}/auth/:action` },
      { source: '/api/account', destination: `${api}/account` },
      { source: '/api/account/avatar', destination: `${api}/account/avatar` },
      { source: '/api/plan-periods/:path*', destination: `${api}/plan-periods/:path*` },
      { source: '/api/action-plan/:path*', destination: `${api}/action-plan/:path*` },
      { source: '/api/action-logs/:path*', destination: `${api}/action-logs/:path*` },
      { source: '/api/features', destination: `${api}/features` },
      { source: '/api/plan-tracking/:path*', destination: `${api}/plan-tracking/:path*` },
      { source: '/api/task-assignments/:path*', destination: `${api}/task-assignments/:path*` },
      { source: '/api/notifications/:path*', destination: `${api}/notifications/:path*` },
      { source: '/api/blocking/:path*', destination: `${api}/blocking/:path*` },
      { source: '/api/pomodoro/:path*', destination: `${api}/pomodoro/:path*` },
      { source: '/api/me/preferences', destination: `${api}/me/preferences` },
      { source: '/api/dashboard/blocking', destination: `${api}/dashboard/blocking` },
      { source: '/api/dashboard/blocking/current', destination: `${api}/dashboard/blocking/current` },
      { source: '/api/reports/period-overview', destination: `${api}/reports/period-overview` },
      { source: '/api/audit-events/:path*', destination: `${api}/audit-events/:path*` },
      { source: '/api/admin/feature-policies/:path*', destination: `${api}/admin/feature-policies/:path*` },
      { source: '/api/quarter-projects/:path*', destination: `${api}/quarter-projects/:path*` },
      { source: '/api/projects/:path*', destination: `${api}/projects/:path*` },
      { source: '/api/evidence/:id/content', destination: `${api}/evidence/:id/content` },
      { source: '/api/evidence/:id', destination: `${api}/evidence/:id` },
      { source: '/api/learning/:path*', destination: `${api}/learning/:path*` },
      { source: '/api/knowledge/:path*', destination: `${api}/knowledge/:path*` },
      { source: '/api/finance/:path*', destination: `${api}/finance/:path*` },
      { source: '/api/reflections/:path*', destination: `${api}/reflections/:path*` },
    ];
  },
};

export default config;
