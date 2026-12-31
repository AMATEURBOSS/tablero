import type { Options } from './flow'
import { board, useT } from './i18n'

const times = [15, 30, 45, 60, 120, 180, 300, 600, 86400]
export const useTimeLabel = () => {
  const t = useT()
  return (s: number) => (s >= 86400 ? t('oneDay') : s >= 60 ? t('minutes', s / 60) : t('seconds', s))
}

/** Match length, doubling cube and turn timer. */
export default function OptionFields({ value, onChange }: { value: Options; onChange: (o: Options) => void }) {
  const t = useT()
  const label = useTimeLabel()
  return (
    <>
      <fieldset>
        <legend>{t('matchLength')}</legend>
        <div className="choices">
          {[1, 3, 5, 7].map(n => (
            <label key={n}><input type="radio" name="points" checked={value.matchTo === n} onChange={() => onChange({ ...value, matchTo: n })} /><span>{n === 1 ? t('oneGame') : t('toPoints', n)}</span></label>
          ))}
        </div>
      </fieldset>
      <label className="check"><input type="checkbox" checked={value.seconds !== null} onChange={e => onChange({ ...value, seconds: e.target.checked ? 60 : null })} />
        <span>{t('timer')}<small>{t('timerHint')}</small></span></label>
      {value.seconds !== null && (
        <label>{t('timePerTurn')}
          <select value={value.seconds} onChange={e => onChange({ ...value, seconds: +e.target.value })}>{times.map(s => <option key={s} value={s}>{label(s)}</option>)}</select>
        </label>
      )}
      <label className="check"><input type="checkbox" checked={value.cube} onChange={e => onChange({ ...value, cube: e.target.checked })} />
        <span>{t('cube')}<small>{t('cubeHint')}</small></span></label>
      {value.cube && <label className="check check-sub"><input type="checkbox" checked={value.cubeFree ?? false} onChange={e => onChange({ ...value, cubeFree: e.target.checked })} />
        <span>{t('cubeFree')}<small>{t('cubeFreeHint')}</small></span></label>}
    </>
  )
}

export function BoardPicker() {
  const t = useT()
  const current = board.use()
  return (
    <fieldset>
      <legend>{t('boardStyle')}</legend>
      <div className="boards">
        {(['talavera', 'classic', 'beach', 'night'] as const).map(b => (
          <label key={b} data-board={b}>
            <input type="radio" name="board" checked={current === b} onChange={() => board.set(b)} />
            <span><i className="swatch" aria-hidden><i /><i /><b /><b /></i>{t(`board_${b}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
