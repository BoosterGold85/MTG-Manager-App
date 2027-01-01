import { test, expect } from '@playwright/test';
import { seed, section } from './workspaceHelpers';
import { routeCardImages } from './imageFixtures';
import { allStorage, addStorageSentinels } from './analyzerStorage';
import { reignOfDragonsFixture } from '../recommendationFixtures';
import { dnaFixture } from '../dnaFixtures';
import { oracleCard } from '../upgradeCandidates';
import type { CardMetadata } from '../../src/models/collection';

// Synthetic colourless cards so the commander's identity admits them; no named-card behaviour.
function fixture() {
  const f = reignOfDragonsFixture();
  const visitor = { ...oracleCard('Lab Visitor', '{1}', 1, 'Creature — Bear', '', []), power: '2', toughness: '2' };
  const observer = { ...oracleCard('Lab Observer', '{1}', 1, 'Artifact Creature — Scout', 'Whenever another creature enters, you gain 1 life.', []), power: '1', toughness: '1' };
  const riddle = oracleCard('Lab Riddle', '{2}', 2, 'Artifact', 'Do an unresolved action.', []);
  const offColor = oracleCard('Lab Outsider', '{G}', 1, 'Creature — Elf', 'Whenever another creature enters, you gain 1 life.', ['G']);
  const own = (card: CardMetadata) => { f.state.metadata[card.scryfallId] = card; f.state.items.push({ id: `owned:${card.name}`, scryfallId: card.scryfallId, setCode: 'cnd', collectorNumber: card.name, finish: 'nonfoil', language: 'en', condition: 'NM', binderName: '', binderType: '', quantityOwned: 1, quantityAssigned: 0, quantityUnassigned: 1, sourceRows: [] }); };
  f.state.metadata[visitor.scryfallId] = visitor;
  f.deck.entries!.push({ id: visitor.name, board: 'main', quantity: 1, name: visitor.name, cardIdentity: visitor.oracleId!, scryfallId: visitor.scryfallId });
  for (const card of [observer, riddle, offColor]) own(card);
  return { ...f, visitor, observer, riddle, offColor };
}

test.beforeEach(async ({ page }) => { await routeCardImages(page); });

test('automatic discovery reports what an owned candidate adds, abstains on unreadable text, and leaves storage intact', async ({ page }) => {
  const f = fixture();
  await seed(page, f.state, f.deck.name, 'Upgrades'); await addStorageSentinels(page); const before = await allStorage(page);
  const lab = page.getByRole('region', { name: 'Experimental Brew Lab', exact: true });
  await lab.getByRole('button', { name: 'Open Brew Lab', exact: true }).click();
  const discovery = lab.getByRole('region', { name: 'Automatic chain discovery', exact: true });
  await expect(discovery).toContainText("outside your commander's color identity");
  await discovery.getByRole('button', { name: /Find chains for my owned candidates/ }).click();
  const results = discovery.getByLabel('Automatic discovery results');
  await expect(results).toBeVisible({ timeout: 60000 });
  const chain = results.getByRole('article', { name: 'Chains for Lab Observer' });
  await expect(chain).toContainText('Adds +1 life gained');
  await expect(chain).toContainText('Lab Visitor');
  await chain.getByText('How it works and what was assumed', { exact: true }).first().click();
  await expect(chain).toContainText('Lab Observer: Whenever another creature enters, you gain 1 life.');
  await expect(chain).toContainText('0 in the same scenario without Lab Observer');
  await expect(results).toContainText('not a score');
  // Unknown is listed as unreadable, never as a weak card; off-identity cards are not tested at all.
  await results.getByText(/Not readable yet — Unknown, not weak/).click();
  await expect(results).toContainText('Lab Riddle — Do an unresolved action.');
  await expect(results).not.toContainText('Lab Outsider');
  // Hand-off to the same-card comparison keeps the original engine as the baseline.
  // The card picker uses the same eligibility: off-identity cards are hidden and each Oracle card appears once.
  const picker = lab.getByRole('combobox', { name: 'Brew Lab card' });
  await expect(picker.locator('option', { hasText: 'Lab Outsider' })).toHaveCount(0);
  await expect(picker.locator('option', { hasText: 'Lab Observer' })).toHaveCount(1);
  await expect(lab).toContainText("hidden for being outside your commander's color identity");
  await chain.getByRole('button', { name: 'Compare Lab Observer with the original Brew Engine' }).click();
  await expect(lab).toContainText('Lab Observer · same-card comparison');
  await expect(lab).toContainText('Original Brew Score');
  const single = lab.getByRole('region', { name: 'Automatic chain discovery for this card' });
  await single.getByRole('button', { name: 'Find chains for Lab Observer automatically' }).click();
  await expect(single.getByLabel('Automatic discovery results')).toContainText('Adds +1 life gained');
  // Removing the only readable partner removes the evidence that named it.
  await lab.getByRole('combobox', { name: 'Brew Lab remove card' }).selectOption(f.visitor.scryfallId);
  const removal = lab.getByRole('region', { name: 'Removal preview' });
  await expect(removal).toContainText('copy of Lab Visitor left out');
  await removal.getByRole('button', { name: "Compare Lab Observer's chains with and without Lab Visitor" }).click();
  const compared = removal.getByLabel('Removal comparison results');
  await expect(compared).toContainText('With Lab Visitor: 1 witnessed chain', { timeout: 60000 });
  await expect(compared).toContainText('loses Lab Visitor as one of the deck cards that completed it');
  await expect(compared).toContainText('Unknown, not absent');
  const after = lab.getByRole('region', { name: 'Automatic chain discovery for this card' });
  await after.getByRole('button', { name: 'Find chains for Lab Observer automatically' }).click();
  await expect(after.getByLabel('Automatic discovery results')).toBeVisible();
  await expect(after.getByLabel('Automatic discovery results')).not.toContainText('Lab Visitor');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await lab.getByRole('button', { name: 'Close Brew Lab', exact: true }).click();
  await section(page, 'Overview'); await section(page, 'Upgrades');
  expect(await allStorage(page)).toEqual(before);
});

test('cancelling discovery terminates the worker and changes nothing', async ({ page }) => {
  const f = fixture();
  await seed(page, f.state, f.deck.name, 'Upgrades'); await addStorageSentinels(page); const before = await allStorage(page);
  await page.route(/(?:assets\/discovery\.worker-[^/]+\.js|src\/experimental\/universal\/discovery\.worker\.ts)/, r => r.fulfill({ contentType: 'application/javascript', body: 'self.onmessage=()=>{};' }));
  const lab = page.getByRole('region', { name: 'Experimental Brew Lab', exact: true });
  await lab.getByRole('button', { name: 'Open Brew Lab', exact: true }).click();
  const discovery = lab.getByRole('region', { name: 'Automatic chain discovery', exact: true });
  await discovery.getByRole('button', { name: /Find chains for my owned candidates/ }).click();
  await discovery.getByRole('button', { name: 'Cancel discovery' }).click();
  await expect(discovery.getByRole('alert')).toContainText('cancelled');
  await expect(discovery.getByRole('button', { name: /Find chains for my owned candidates/ })).toBeEnabled();
  expect(await allStorage(page)).toEqual(before);
});

// Prototype: "What you might be missing" on the deck overview. Synthetic colourless Vehicle chain only.
test('What you might be missing: the synthetic Vehicle chain, copy availability, and an unchanged collection at 360 px', async ({ page }) => {
  const captain = oracleCard('Test Captain', '{3}', 3, 'Legendary Creature — Fox Pilot', 'Flying\nWhenever a Vehicle you control enters, draw a card if it has flying. Otherwise, put a flying counter on it.', [], { power: '1', toughness: '3' });
  const marshal = oracleCard('Test Marshal', '{3}', 3, 'Creature — Human Pilot', 'Flying\nVehicles you control have flying.', [], { power: '3', toughness: '1' });
  const cart = oracleCard('Test Cart', '{2}', 2, 'Artifact — Vehicle', 'Crew 1', [], { power: '3', toughness: '3' });
  const wagon = oracleCard('Test Wagon', '{3}', 3, 'Artifact — Vehicle', 'Crew 2', [], { power: '5', toughness: '4' });
  const f = dnaFixture(captain, [cart, wagon]);
  f.deck.intelligenceIntent = { plan: 'Vehicles that fly', target: 'casual' };
  const own = (card: typeof marshal, unassigned: number) => {
    f.state.metadata[card.scryfallId] = card;
    f.state.items.push({ id: `owned:${card.name}`, scryfallId: card.scryfallId, setCode: 'cnd', collectorNumber: card.name, finish: 'nonfoil', language: 'en', condition: 'NM', binderName: '', binderType: '', quantityOwned: 1, quantityAssigned: 1 - unassigned, quantityUnassigned: unassigned, sourceRows: [] });
  };
  own(marshal, 1);
  await seed(page, f.state, f.deck.name); await addStorageSentinels(page); const before = await allStorage(page);
  await section(page, 'Overview');
  const panel = page.getByRole('region', { name: 'What you might be missing', exact: true });
  await expect(panel).toContainText('Saved plan: “Vehicles that fly” · Casual');
  await panel.getByRole('combobox', { name: 'Focus card', exact: true }).selectOption(marshal.scryfallId);
  await panel.getByRole('button', { name: /Find what Test Marshal opens up/ }).click();
  const findings = panel.getByLabel('Findings for Test Marshal');
  await expect(findings).toBeVisible({ timeout: 60000 });
  // Crew reclassified as potentially relevant: the vehicle chain depends on Crew, so it is not witnessed here.
  await expect(findings).toContainText('No chain was witnessed for Test Marshal');
  await expect(findings).not.toContainText('Adds +1 cards drawn with Test Captain');
  await expect(panel.getByLabel('Copy availability')).toContainText('Unallocated copy available: 1 of 1');
  await expect(findings).toContainText('not testable partners');
  // No cut or swap control in the prototype.
  await expect(panel.getByRole('button', { name: /swap|cut|remove/i })).toHaveCount(0);
  // Narrow phone: no horizontal page scroll, and no saved storage changed.
  const viewport = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport);
  expect(await allStorage(page)).toEqual(before);
});
