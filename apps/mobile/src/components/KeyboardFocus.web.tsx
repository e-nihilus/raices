import { useDevice } from "../state/DevicePreferences";
export function KeyboardFocus() {
  const { reduced, palette } = useDevice();
  return (
    <style>{`
 :focus-visible {outline:3px solid ${palette.primary} !important;outline-offset:2px;box-shadow:0 0 0 2px ${palette.card} !important;scroll-margin-block:12px}
 [dir="auto"],[role="heading"] {overflow-wrap:anywhere}
 [data-testid^="record-mode-"] {min-width:min-content}
 [data-testid^="record-mode-"] [dir="auto"] {overflow-wrap:normal}
 input::placeholder, textarea::placeholder {opacity:1}
 ${reduced ? "" : `@media(prefers-reduced-motion:no-preference){ :is(button,[role=button],input,textarea){transition:background-color .18s,opacity .18s,transform .18s} }`}
 @media (forced-colors:active){:focus-visible {outline-color:Highlight !important}}
 `}</style>
  );
}
