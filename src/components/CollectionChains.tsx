import { useMemo, useState } from 'react';
import { CHAIN_THEME_TEXT, type ChainEntry, type ChainFamily, type ChainReport, type ChainTheme } from '../experimental/collection/chainDiscovery';

const ROLE_TEXT: Record<ChainEntry['cards'][number]['role'], string> = { source: 'Source', outlet: 'Outlet', modifier: 'Modifier' };
const LIMIT_FAMILY_SHOWN = 2;

/** Three-card chains, grouped into interaction families. Read-only: nothing here changes saved data. */
export function CollectionChains({ report, cardName, theme }: { report: ChainReport; cardName: string; theme: ChainTheme | '' }) {
  const [open, setOpen] = useState<string>('');
  const families = useMemo(() => {
    const keep = (c: ChainEntry) => (!theme || c.theme === theme) && (!cardName || c.cards.some((x) => x.name === cardName));
    return report.families
      .map((f): ChainFamily => ({ ...f, members: f.members.filter(keep) }))
      .filter((f) => f.members.length > 0);
  }, [report, cardName, theme]);
  const count = families.reduce((n, f) => n + f.members.length, 0);

  return (
    <section aria-label="Three-card chains" className="collection-chains">
      <h4>Three-card chains · tested in the game engine</h4>
      <p className="meta-text">
        Each chain is a sequence of three owned cards that the game engine ran, with a two-card baseline. A chain is listed only when the third card changes the result.
        Chains are finite per turn and are never called infinite. {report.chains.length} verified across {report.families.length} interaction families.
        {report.truncated ? ' The search hit its limit; some chains may be missing.' : ''}
      </p>
      <p role="status">{count} chains shown in {families.length} families</p>
      {families.length === 0 && <p className="meta-text">No chain matches these filters.</p>}
      {families.map((f) => (
        <FamilyBlock key={f.family} family={f} open={open} onToggle={setOpen} />
      ))}
    </section>
  );
}

function FamilyBlock({ family, open, onToggle }: { family: ChainFamily; open: string; onToggle: (id: string) => void }) {
  const [first, ...rest] = family.members;
  return (
    <div style={{ borderTop: '1px solid var(--border, #ddd)', padding: '0.5rem 0' }}>
      <p><strong>{family.title}</strong> <span className="meta-text">· {family.members.length} {family.members.length === 1 ? 'variation' : 'variations'}</span></p>
      <ChainRow entry={first} open={open === first.id} onToggle={() => onToggle(open === first.id ? '' : first.id)} />
      {rest.length > 0 && (
        <p className="meta-text">
          Also: {rest.slice(0, LIMIT_FAMILY_SHOWN).map((m) => m.cards.find((x) => x.role === 'outlet')?.name ?? m.id).join(', ')}
          {rest.length > LIMIT_FAMILY_SHOWN ? ` and ${rest.length - LIMIT_FAMILY_SHOWN} more` : ''} (same mechanism with a different outlet or modifier).
        </p>
      )}
    </div>
  );
}

function ChainRow({ entry: e, open, onToggle }: { entry: ChainEntry; open: boolean; onToggle: () => void }) {
  return (
    <div style={{ padding: '0.25rem 0' }}>
      <button className="management-button" aria-expanded={open} onClick={onToggle} style={{ textAlign: 'left', width: '100%', overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
        <strong>{e.cards.map((c) => c.name).join(' + ')}</strong>
        <span className="meta-text"> · {CHAIN_THEME_TEXT[e.theme]} · {e.availableNow ? 'you have every copy not in a deck' : 'a copy is already in a deck'} · Tested in the game engine</span>
      </button>
      {open && (
        <div style={{ paddingLeft: '0.75rem', marginTop: '0.5rem' }}>
          <p><strong>Cards involved</strong></p>
          <ul>
            {e.cards.map((c) => (
              <li key={c.oracleId}>{ROLE_TEXT[c.role]}: {c.name} <span className="meta-text">({c.ownedUnassigned} of your copies not in a deck)</span></li>
            ))}
          </ul>
          <p><strong>Mechanical sequence</strong></p>
          <ol>{e.sequence.map((s) => <li key={s}>{s}</li>)}</ol>
          <p><strong>Resources</strong>: produced {e.produced.length ? e.produced.join(', ') : 'nothing'}; consumed {e.consumed.length ? e.consumed.join(', ') : 'nothing'}.</p>
          <p><strong>Gain over the two-card line</strong>: {e.contribution.join(', ')}.</p>
          <p><strong>Commanders you own that fit</strong>: {e.compatibleCommanders.length ? `${e.compatibleCommanders.slice(0, 8).map((x) => x.name).join(', ')}${e.compatibleCommanders.length > 8 ? ` and ${e.compatibleCommanders.length - 8} more` : ''}` : 'none owned with this colour identity'}</p>
          <p><strong>Evidence</strong>: tested in the game engine, with a two-card baseline and a third-card check. Not a rules-validated claim beyond the engine.</p>
          <p><strong>Limitations</strong>: {e.limitation}</p>
        </div>
      )}
    </div>
  );
}
