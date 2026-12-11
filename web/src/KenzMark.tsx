export default function KenzMark({ light = false }: { light?: boolean }) {
  return <img src={light ? '/kenz-mark-white.svg' : '/kenz-mark.svg'} alt="" style={{ height: '1.2em', width: 'auto', verticalAlign: '-0.2em', marginInlineEnd: '0.3em' }} />
}
