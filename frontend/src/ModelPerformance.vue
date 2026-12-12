<script setup>
import { computed, ref, shallowRef } from 'vue';

const props = defineProps({ dashboard: Object });
const { labels: l, locale, duration } = props.dashboard;
const samples = shallowRef(props.dashboard.samples);
const period = ref(0);
const selected = ref(null);
const compare = ref(false);
const now = ref(Date.now());
const models = computed(() => [...new Set(samples.value.map(s => s.model))].sort((a,b) => a.localeCompare(b, locale)));
const selectedSamples = computed(() => samples.value.filter(s =>
  (selected.value === null || s.model === selected.value) &&
  (!period.value || (s.at > 0 && s.at >= now.value - period.value * 86400000 && s.at <= now.value))));

function refresh() {
  samples.value = props.dashboard.read();
  now.value = Date.now();
  if (!models.value.includes(selected.value)) selected.value = null;
}

function summarize(items) {
  const sum = key => items.reduce((n, s) => n + Number(s[key] || 0), 0);
  const count = key => items.reduce((n, s) => n + Number(s[key] != null), 0);
  const avg = (key, format) => count(key) ? format(sum(key) / count(key)) : '—';
  const total = key => count(key) ? fmt(sum(key)) : '—';
  const calls = sum('calls'), results = sum('results'), errors = sum('errors');
  const steps = items.filter(s => s.calls > 0).length;
  return {
    n: items.length, calls, results, errors, success: pct(results - errors, results),
    loops: sum('loop'), retries: sum('retry'), cut: sum('cut'), empty: sum('empty'),
    up: items.filter(s => s.rating === 1).length, down: items.filter(s => s.rating === -1).length,
    tokens: total('tokens'), input: total('input'), output: total('output'),
    speed: avg('speed', n => fmt(n) + ' tok/s'), ms: avg('ms', duration), first: avg('ttft', duration),
    ops: steps ? fmt(sum('ops') / steps) : '—', parallel: pct(items.filter(s => s.ops > 1).length, steps),
    coverage: key => fmt(count(key)) + ' / ' + fmt(items.length),
  };
}
const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
const fmt = n => numbers.format(n);
const pct = (n, d) => d ? fmt(100 * n / d) + '%' : '—';
const summary = computed(() => summarize(selectedSamples.value));
const rows = computed(() => {
  const groups = new Map();
  for (const item of selectedSamples.value) {
    const key = JSON.stringify([item.model, compare.value ? item.profile : '']);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].map(([id, items]) => ({
    id, model: items[0].model || l.unknown, profile: l.profiles[items[0].profile] || l.unknown,
    ...summarize(items),
  })).sort((a,b) => compare.value ? a.model.localeCompare(b.model, locale) || b.n - a.n : b.n - a.n);
});
const columns = computed(() => [l.model, l.steps, l.speed, l.average, l.first, l.success, l.loops, l.feedback]);
</script>

<template>
  <div class="modal-body model-performance">
    <div class="perf-controls">
      <select class="input" v-model="period" :aria-label="l.period">
        <option v-for="(days,i) in [0,7,30]" :key="days" :value="days">{{ l.periods[i] }}</option>
      </select>
      <select class="input" v-model="selected" :aria-label="l.model">
        <option :value="null">{{ l.all }}</option>
        <option v-for="name in models" :key="name" :value="name">{{ name || l.unknown }}</option>
      </select>
      <label><input type="checkbox" v-model="compare"> {{ l.compare }}</label>
      <button type="button" class="btn sm" @click="refresh">{{ l.refresh }}</button>
    </div>
    <template v-if="rows.length">
      <dl class="perf-summary" aria-live="polite">
        <div><dt>{{ l.steps }}</dt><dd>{{ fmt(summary.n) }}</dd></div>
        <div><dt>{{ l.tokens }}</dt><dd>{{ summary.tokens }}</dd><small>{{ summary.coverage('tokens') }} · {{ l.steps }}</small></div>
        <div><dt>{{ l.tools }}</dt><dd>{{ fmt(summary.calls) }}</dd><small>{{ l.errors }} · {{ fmt(summary.errors) }}</small></div>
        <div><dt>{{ l.loops }}</dt><dd>{{ fmt(summary.loops) }}</dd><small>{{ l.retries }} · {{ fmt(summary.retries) }}</small></div>
      </dl>
      <div class="mstats-wrap" tabindex="0">
        <table class="ab-table perf-table">
          <thead><tr><th v-for="label in columns" :key="label" scope="col">{{ label }}</th></tr></thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id">
              <td><b>{{ r.model }}</b><small v-if="compare">{{ r.profile }}</small></td>
              <td :data-label="l.steps">{{ fmt(r.n) }}</td>
              <td :data-label="l.speed">{{ r.speed }}</td>
              <td :data-label="l.average">{{ r.ms }}</td>
              <td :data-label="l.first">{{ r.first }}</td>
              <td :data-label="l.success">{{ r.success }}<small v-if="r.results">{{ fmt(r.results-r.errors) }} / {{ fmt(r.results) }}</small></td>
              <td :data-label="l.loops">{{ pct(r.loops,r.n) }}</td>
              <td :data-label="l.feedback">{{ r.up || r.down ? '↑ ' + r.up + '  ↓ ' + r.down : '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="muted small">{{ l.scope }}</p>
      <details>
        <summary>{{ l.details }}</summary>
        <section v-for="r in rows" :key="r.id">
          <h4>{{ r.model }}<template v-if="compare"> · {{ r.profile }}</template></h4>
          <dl class="perf-details">
            <div v-for="[label,value] in [[l.tokens,r.tokens],[l.input,r.input],[l.output,r.output],[l.tools,fmt(r.calls)],[l.errors,fmt(r.errors)],[l.perStep,r.ops],[l.parallel,r.parallel],[l.empty,r.empty],[l.cut,r.cut],[l.loops,r.loops],[l.retries,r.retries],[l.feedback,'↑ ' + r.up + '  ↓ ' + r.down]]" :key="label">
              <dt>{{ label }}</dt><dd>{{ value }}</dd>
            </div>
          </dl>
          <small>{{ l.coverage }} · {{ l.speed }} {{ r.coverage('speed') }} · {{ l.tokens }} {{ r.coverage('tokens') }} · {{ l.average }} {{ r.coverage('ms') }} · {{ l.first }} {{ r.coverage('ttft') }}</small>
        </section>
        <p class="muted small">{{ l.parallelHint }}</p>
      </details>
    </template>
    <p v-else role="status">{{ l.none }}</p>
    <p class="muted small">{{ l.missing }}</p>
  </div>
</template>

<style scoped>
.model-performance { container-type:inline-size; overflow-wrap:anywhere; }
.perf-controls { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.perf-controls select { width:auto; flex:1 1 144px; min-width:0; max-width:100%; }
.perf-controls label { font-size:13px; }
.perf-summary,.perf-details { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:16px; padding:16px 0; border-block:1px solid var(--line); }
dt,small { color:var(--muted); font-size:12px; }
small { display:block; }
dd { margin:4px 0; font-weight:600; font-variant-numeric:tabular-nums; }
.perf-summary dd { font-size:20px; }
.perf-table { font-size:13px; font-variant-numeric:tabular-nums; }
.perf-table th,.perf-table td { padding:10px 5px; }
.perf-table th { font-size:12px; color:var(--muted); }
.perf-table td:first-child { min-width:105px; max-width:200px; }
@container (min-width: 721px) {
  .perf-table tr th:not(:first-child), .perf-table tr td:not(:first-child) { width:10%; overflow-wrap:normal; }
  .perf-table tr th:nth-child(6), .perf-table tr td:nth-child(6) { width:13%; }
}
summary { cursor:pointer; font-weight:600; }
@container (max-width: 720px) {
  .perf-summary,.perf-details { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .perf-table thead { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
  .perf-table,.perf-table tbody,.perf-table tr { display:block; }
  .perf-table tr { border-bottom:1px solid var(--line); padding:8px 0; }
  .perf-table tr td,.perf-table tr td:first-child { display:flex; align-items:center; justify-content:space-between; gap:6px; border:0; padding:4px 0; width:auto; max-width:none; flex-wrap:wrap; }
  .perf-table td[data-label]::before { content:attr(data-label); color:var(--muted); margin-right:auto; }
}
</style>
