const icons = {
  dashboard: (
    <>
      <path d="M3 3v17h18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      <path d="M6 11h2.6v6H6zm8-3h2.6v9H14z" opacity=".68"/>
      <path d="M10 5h2.6v12H10zm8 5h2.6v7H18z"/>
    </>
  ),
  plan: (
    <>
      <path d="M5 3v18M12 3v18M19 3v18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".72"/>
      <rect x="2.5" y="6" width="5" height="8" rx="1.4"/>
      <rect x="9.5" y="11" width="5" height="7" rx="1.4"/>
      <rect x="16.5" y="5" width="5" height="6" rx="1.4"/>
    </>
  ),
  work: (
    <>
      <path d="M8 6V4.6C8 3.7 8.7 3 9.6 3h4.8c.9 0 1.6.7 1.6 1.6V6" fill="none" stroke="currentColor" strokeWidth="1.8"/>
      <path d="M2 8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v3.2l-8 1.6V12h-4v.8l-8-1.6z"/>
      <path d="M2 13l8 1.6V16h4v-1.4l8-1.6v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" opacity=".72"/>
    </>
  ),
  time: (
    <>
      <path d="M9.5 2h5m-2.5 0v3m6.5 2 2-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      <path fillRule="evenodd" d="M21 13.5a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM11 8v6l4.6 2.7 1-1.7-3.6-2.1V8z"/>
    </>
  ),
  learning: (
    <>
      <path d="M12 2.7 1 8l11 5.3 9-4.4V16h1.7V8z"/>
      <path d="M5 12l7 3.4 7-3.4v5.2c-4.5 3.2-9.5 3.2-14 0z" opacity=".73"/>
    </>
  ),
  finance: (
    <>
      <path d="M2 7V6a2 2 0 0 1 1.6-2l14-2v5z" opacity=".66"/>
      <path d="M2 6.5h17a2 2 0 0 1 2 2V10h-5a3.5 3.5 0 0 0 0 7h5v1.5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/>
      <path fillRule="evenodd" d="M16 11.5h6v4h-6a2 2 0 0 1 0-4Zm.2 1.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Z" opacity=".82"/>
    </>
  ),
  personal: (
    <>
      <circle cx="12" cy="7" r="4.5"/>
      <path d="M3.5 20v-1.4c0-3.5 3.3-5.4 8.5-5.4s8.5 1.9 8.5 5.4V20z" opacity=".82"/>
    </>
  ),
  admin: (
    <>
      <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
        <path d="M11.0 1.8 13.0 1.8 14.3 4.3 15.8 4.9 18.5 4.1 19.9 5.5 19.1 8.2 19.7 9.7 22.2 11.0 22.2 13.0 19.7 14.3 19.1 15.8 19.9 18.5 18.5 19.9 15.8 19.1 14.3 19.7 13.0 22.2 11.0 22.2 9.7 19.7 8.2 19.1 5.5 19.9 4.1 18.5 4.9 15.8 4.3 14.3 1.8 13.0 1.8 11.0 4.3 9.7 4.9 8.2 4.1 5.5 5.5 4.1 8.2 4.9 9.7 4.3Z" />
        <circle cx="12" cy="12" r="3.6"/>
      </g>
    </>
  ),
};

export function RailIcon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{icons[name]}</svg>;
}
