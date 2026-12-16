export function HorizonMark({size=40}:{size?:number}) {
  return (
    <svg className="horizon-mark" width={size} height={size} viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
      <path d="M2.4 18A17.7 17.7 0 0 1 37.6 18H2.4Z M.5 21H39.5L39 24.5H1Z M4 27.5H36Q35 29.6 33 31.4H7Q5 29.6 4 27.5Z M10 34.2H30Q20 41.1 10 34.2Z"/>
    </svg>
  );
}
