import { useEffect } from 'react';
import { X } from 'lucide-react';
import { ELEMENTS, type SeasonsDieView } from '@bgx/protocol/games/seasons';
import { dieArt, elementArt } from './art';

const NAMES = { water: '水', earth: '土', fire: '火', air: '风' };

export function DiceReference({ die, onClose }: { die: SeasonsDieView; onClose: () => void }) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);
  return <div className="ss-modal-backdrop" onClick={onClose}>
    <section className="ss-dice-reference" role="dialog" aria-modal="true" aria-label="季节骰六面"
      onClick={(event) => event.stopPropagation()}>
      <header><b>季节骰 {die.letter.toUpperCase()} · 六面</b>
        <button type="button" title="关闭" aria-label="关闭骰面参考" onClick={onClose}><X size={18} /></button></header>
      {die.faces?.map(({ face, pip, rewards }) => <div className="ss-dice-reference-row" key={face}>
        <img className="ss-reference-face" src={dieArt(die.letter, die.id, face)} alt={`第 ${face} 面`} />
        <span className="ss-reference-rewards">
          {ELEMENTS.map((element) => (rewards[element] ?? 0) > 0 && <span key={element}>
            <img src={elementArt(element)} alt={NAMES[element]} />×{rewards[element]}</span>)}
          {!!rewards.crystals && <span>水晶 +{rewards.crystals}</span>}
          {rewards.summon && <span>召唤等级 +1</span>}
          {rewards.card && <span>抽牌</span>}
          {rewards.transmute && <span>可晶化</span>}
        </span><small>推进 {pip}</small>
      </div>)}
    </section>
  </div>;
}
