// dist/assets/app-*.js boyutunu bütçeyle karşılaştırır. Yerelde eski sürümler kalabildiği için
// en yeni dosya ölçülür. Aşımda CI'da GitHub uyarısı üretir (BUNDLE_STRICT=1 ise başarısız olur).
import { readdirSync, statSync, appendFileSync } from 'node:fs';
import path from 'node:path';

const dir = path.resolve('dist/assets');
const budgetKb = Number(process.env.BUNDLE_BUDGET_KB || 700);
const files = readdirSync(dir).filter(f => /^app-.*\.js$/.test(f))
  .map(f => ({ f, st: statSync(path.join(dir, f)) }))
  .sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
if (!files.length) { console.error('dist/assets/app-*.js bulunamadı; önce build çalıştırın.'); process.exit(1); }

const { f, st } = files[0];
const kb = st.size / 1024;
const line = `${f}: ${kb.toFixed(1)} KB (bütçe ${budgetKb} KB)`;
console.log(line);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bundle boyutu\n${line}\n`);
if (kb > budgetKb) {
  console.log(`::warning title=Bundle şişti::${line}`);
  if (process.env.BUNDLE_STRICT === '1') process.exit(1);
}
