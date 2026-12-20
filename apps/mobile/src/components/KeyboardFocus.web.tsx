export function KeyboardFocus() {
  return (
    <style>{`
 :focus-visible {outline:3px solid #244938 !important;outline-offset:2px;box-shadow:0 0 0 2px #fff !important;scroll-margin-block:12px}
 [dir="auto"],[role="heading"] {overflow-wrap:anywhere}
 input::placeholder, textarea::placeholder {color:#505e55 !important;opacity:1}
 @media (forced-colors:active){:focus-visible {outline-color:Highlight !important}}
 `}</style>
  );
}
