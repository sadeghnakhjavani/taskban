import React from 'react'

/** Google's four-colour "G": "connect Google" buttons and Google Calendar events. */
export const GoogleIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg aria-hidden className={className} viewBox="0 0 24 24">
    <path
      d="M23.52 12.27c0-.82-.07-1.6-.2-2.36H12v4.46h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.57-5.17 3.57-8.73Z"
      fill="#4285F4"
    />
    <path
      d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3.01c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.95H1.27v3.11A12 12 0 0 0 12 24Z"
      fill="#34A853"
    />
    <path d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.6h-4a12 12 0 0 0 0 10.8l4-3.11Z" fill="#FBBC05" />
    <path
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.27 6.6l4 3.11C6.22 6.86 8.87 4.75 12 4.75Z"
      fill="#EA4335"
    />
  </svg>
)
