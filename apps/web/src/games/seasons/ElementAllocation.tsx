import { Minus, Plus } from 'lucide-react';
import { ELEMENTS, type Element } from '@bgx/protocol/games/seasons';
import { elementArt } from './art';

export function ElementAllocation({ value, onChange, amount, caps = {}, allowed = ELEMENTS }: {
  value: Partial<Record<Element, number>>;
  onChange: (value: Record<Element, number>) => void;
  amount: number;
  caps?: Partial<Record<Element, number>>;
  allowed?: readonly Element[];
}) {
  const names = { water: '水', air: '风', fire: '火', earth: '土' };
  const total = ELEMENTS.reduce((sum, element) => sum + (value[element] ?? 0), 0);
  const update = (element: Element, count: number) =>
    onChange({ water: 0, air: 0, fire: 0, earth: 0, ...value, [element]: count });
  return <div className="ss-element-allocation">
    {allowed.filter((element) => (caps[element] ?? amount) > 0).map((element) =>
      <div className="ss-element-stepper" key={element}>
        <img src={elementArt(element)} alt={`${names[element]}元素`} />
        <button type="button" aria-label={`减少${names[element]}元素`} title={`减少${names[element]}元素`}
          disabled={!value[element]} onClick={() => update(element, (value[element] ?? 0) - 1)}><Minus size={12} /></button>
        <output>{value[element] ?? 0}</output>
        <button type="button" aria-label={`增加${names[element]}元素`} title={`增加${names[element]}元素`}
          disabled={total >= amount || (value[element] ?? 0) >= (caps[element] ?? amount)}
          onClick={() => update(element, (value[element] ?? 0) + 1)}><Plus size={12} /></button>
      </div>)}
  </div>;
}
