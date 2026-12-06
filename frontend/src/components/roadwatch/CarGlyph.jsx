export default function CarGlyph({ className = "", ...props }) {
  return (
    <svg viewBox="0 0 64 26" className={className} aria-hidden="true" {...props}>
      <path
        d="M3.5 18.6v-2.3c0-.8.6-1.4 1.4-1.4h3.3l4.5-6.1c.5-.7 1.4-1.1 2.2-1.1h17.4c.9 0 1.7.4 2.2 1.1l4.3 6.1h9.3c1.1 0 2 .9 2 2v1.7c0 .9-.7 1.6-1.6 1.6H5.1c-.9 0-1.6-.7-1.6-1.6z"
        fill="currentColor"
        opacity="0.94"
      />
      <path
        d="M18.4 15.4l3.3-4.5c.2-.3.5-.4.8-.4h7.7c.3 0 .6.1.8.4l3.2 4.5z"
        fill="currentColor"
        opacity="0.32"
      />
      <circle cx="17.5" cy="20.4" r="3.6" fill="currentColor" opacity="0.6" />
      <circle cx="17.5" cy="20.4" r="1.3" fill="currentColor" opacity="0.12" />
      <circle cx="46.5" cy="20.4" r="3.6" fill="currentColor" opacity="0.6" />
      <circle cx="46.5" cy="20.4" r="1.3" fill="currentColor" opacity="0.12" />
      <circle cx="60.4" cy="16.6" r="1.7" fill="currentColor" opacity="0.45" />
    </svg>
  );
}