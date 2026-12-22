import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import type { GameOptionValues, TournamentFormat, TournamentListView, TournamentParticipantType } from '../lib/api';
import { useMe } from '../hooks/useMe';
import { usePageMeta } from '../hooks/usePageMeta';
import { useToast } from '../hooks/useToast';
import { Toast } from '../components/Toast';
import { GameOptions, defaultOptionValues } from '../components/GameOptions';
import { listGameUis } from '../games';
import { FORMAT_LABEL, PARTICIPANT_LABEL, STAGE_LABEL } from '../lib/tournamentFormat';
import '../styles/tournaments.css';

const FORMATS: TournamentFormat[] = [
  'single_elimination',
  'swiss',
  'double_elimination',
  'team_arena',
  'free',
];

export function TournamentsPage() {
  usePageMeta('BGX · 比赛', 'BGX 比赛活动：报名、赛程、对局与结果。');
  const navigate = useNavigate();
  const { me } = useMe();
  const { toast, show } = useToast();
  const [data, setData] = useState<TournamentListView | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const gameUis = useMemo(() => listGameUis(), []);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('single_elimination');
  const [participantType, setParticipantType] = useState<TournamentParticipantType>('solo');
  const [autoCreate, setAutoCreate] = useState(true);
  const [defaultGameId, setDefaultGameId] = useState(gameUis[0]?.meta.id ?? '');
  const [defaultOptions, setDefaultOptions] = useState<GameOptionValues>(() =>
    defaultOptionValues(gameUis[0]?.meta.options ?? []),
  );
  const [matchNote, setMatchNote] = useState('');
  const [teamsText, setTeamsText] = useState('队伍 A\n队伍 B');
  const [thirdPlace, setThirdPlace] = useState(false);
  const [swissRounds, setSwissRounds] = useState('');

  useEffect(() => {
    setDefaultOptions(defaultOptionValues(gameUis.find((ui) => ui.meta.id === defaultGameId)?.meta.options ?? []));
  }, [defaultGameId, gameUis]);

  useEffect(() => {
    let alive = true;
    api
      .tournaments()
      .then((res) => {
        if (alive) setData(res);
      })
      .catch((err) => {
        if (alive) setError(errorMessage(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  const selectedUi = gameUis.find((ui) => ui.meta.id === defaultGameId) ?? null;

  function changeFormat(next: TournamentFormat) {
    setFormat(next);
    if (next === 'team_arena') setParticipantType('team');
    if (next === 'free') setAutoCreate(false);
    if (next !== 'single_elimination' && next !== 'double_elimination') setThirdPlace(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      const teams = teamsText
        .split(/[\n,，]/)
        .map((item) => item.trim())
        .filter(Boolean);
      const rounds = swissRounds.trim() ? Number(swissRounds) : undefined;
      const res = await api.createTournament({
        name: name.trim(),
        description: description.trim(),
        format,
        participantType,
        autoCreate: format === 'free' ? false : autoCreate,
        defaultGameId,
        defaultOptions,
        matchNote: matchNote.trim(),
        config: {
          ...(format === 'single_elimination' || format === 'double_elimination' ? { thirdPlace } : {}),
          ...(format === 'swiss' && rounds && Number.isFinite(rounds) ? { swissRounds: rounds } : {}),
        },
        teams: participantType === 'team' ? teams : undefined,
      });
      navigate(`/t/${res.tournament.id}`);
    } catch (err) {
      show(errorMessage(err), 'error');
      setBusy(false);
    }
  }

  return (
    <div className="page tn-page">
      <div className="tn-head">
        <div>
          <p className="eyebrow">Tournaments</p>
          <h1>比赛</h1>
          <p className="muted">报名、赛程、对局与结果。赛制不依赖具体游戏规则。</p>
        </div>
        <div className="tn-head-actions">
          <Link to="/" className="btn btn-ghost btn-sm">
            ← 回大厅
          </Link>
          {data?.isAdmin && (
            <button type="button" className="btn btn-primary" onClick={() => setOpen((v) => !v)}>
              {open ? '收起创建' : '创建比赛'}
            </button>
          )}
        </div>
      </div>

      {error && <p className="tn-error">{error}</p>}

      {open && data?.isAdmin && (
        <form className="tn-card tn-form" onSubmit={submit}>
          <h2>新建比赛</h2>
          <label className="tn-field">
            <span>名称</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="例如：冬季鱿鱼杯" required />
          </label>
          <label className="tn-field">
            <span>说明</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={2000} />
          </label>
          <div className="tn-form-row">
            <label className="tn-field">
              <span>赛制</span>
              <select value={format} onChange={(e) => changeFormat(e.target.value as TournamentFormat)}>
                {FORMATS.map((item) => (
                  <option key={item} value={item}>
                    {FORMAT_LABEL[item]}
                  </option>
                ))}
              </select>
            </label>
            <label className="tn-field">
              <span>参赛形式</span>
              <select
                value={participantType}
                disabled={format === 'team_arena'}
                onChange={(e) => setParticipantType(e.target.value as TournamentParticipantType)}
              >
                <option value="solo">{PARTICIPANT_LABEL.solo}</option>
                <option value="team">{PARTICIPANT_LABEL.team}</option>
              </select>
            </label>
            <label className="tn-field">
              <span>默认游戏</span>
              <select value={defaultGameId} onChange={(e) => setDefaultGameId(e.target.value)}>
                {gameUis.map((ui) => (
                  <option key={ui.meta.id} value={ui.meta.id}>
                    {ui.meta.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="tn-form-checks">
            <label>
              <input
                type="checkbox"
                checked={format === 'free' ? false : autoCreate}
                disabled={format === 'free'}
                onChange={(e) => setAutoCreate(e.target.checked)}
              />
              自动为每场建房
            </label>
            {format === 'single_elimination' && (
              <label>
                <input type="checkbox" checked={thirdPlace} onChange={(e) => setThirdPlace(e.target.checked)} />
                进行季军赛
              </label>
            )}
            {format === 'swiss' && (
              <label>
                瑞士轮轮数（留空自动）
                <input
                  className="tn-inline-input"
                  type="number"
                  min={1}
                  max={30}
                  value={swissRounds}
                  onChange={(e) => setSwissRounds(e.target.value)}
                />
              </label>
            )}
          </div>
          {selectedUi && selectedUi.meta.options.length > 0 && (
            <div className="tn-options">
              <GameOptions
                definitions={selectedUi.meta.options}
                values={defaultOptions}
                onChange={(patch) => setDefaultOptions((prev) => ({ ...prev, ...patch }))}
              />
            </div>
          )}
          <label className="tn-field">
            <span>对局备注（创建对局时附带，选手可改）</span>
            <input value={matchNote} onChange={(e) => setMatchNote(e.target.value)} maxLength={2000} />
          </label>
          {participantType === 'team' && (
            <label className="tn-field">
              <span>预设队伍（每行一队，可留空让选手自行报名）</span>
              <textarea value={teamsText} onChange={(e) => setTeamsText(e.target.value)} rows={2} />
            </label>
          )}
          <div className="tn-form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
              {busy ? '创建中…' : '创建比赛'}
            </button>
            {!me && <span className="muted small">未识别到身份，创建时服务端会判断权限。</span>}
          </div>
        </form>
      )}

      {!data && !error && <p className="tn-empty">读取中…</p>}
      {data && data.tournaments.length === 0 && (
        <p className="tn-empty">还没有比赛。{data.isAdmin ? '点右上角创建第一场。' : '等待组织者创建。'}</p>
      )}

      <div className="tn-list">
        {data?.tournaments.map((item) => (
          <Link key={item.id} to={`/t/${item.id}`} className="tn-card tn-list-card">
            <div className="tn-list-head">
              <h2>{item.name}</h2>
              <span className={`tn-badge tn-stage-${item.stage}`}>{STAGE_LABEL[item.stage]}</span>
            </div>
            <p className="tn-list-meta">
              {FORMAT_LABEL[item.format]} · {PARTICIPANT_LABEL[item.participantType]} · 代码{' '}
              <code>{item.code}</code>
            </p>
            <p className="tn-list-meta">
              默认对局 {item.defaultGameName} · {item.entryCount} 人报名
              {item.participantType === 'team' ? ` · ${item.teamCount} 队` : ''}
              {item.autoCreate ? ' · 自动建房' : ' · 手动建房'}
            </p>
          </Link>
        ))}
      </div>
      <Toast toast={toast} />
    </div>
  );
}
