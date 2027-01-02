// 配管の拾い出し｜図面D-01（学習用の架空データ）
// Node.js 24 で node examples/pipe-review-uc01.ts を実行。外部パッケージ・通信は不要。
// node examples/pipe-review-uc01.ts --swap でA・Bの長さの取り違えを再現（終了コード1）。
// node examples/pipe-review-uc01.ts --no-add で原図からの追加操作の欠落を再現（終了コード1）。
// 図面ビューの操作候補と業務ロジックを試す教材。実際の描画やAI推論は行わない。

// 1. UC-01｜原図を見ながら拾い出しを修正する
import assert from "node:assert/strict";
import process from "node:process";

type Pipe = Readonly<{ id: string; m: number }>;
type Row = Pipe & {
  source: "AI" | "手動";
  checked: boolean;
};
type Draft = readonly Row[];

function openDrawing(raw: readonly Pipe[]): Draft {
  return raw.map(p => ({ ...p, source: "AI", checked: false }));
}

// OOUI。原図の位置だけを選んだ場合も追加の入口がある。
function actions(selection: "図面上の位置" | "既存の配管") {
  if (process.argv.includes("--no-add")) return ["長さを修正", "確認"]; // 故障例
  return selection === "図面上の位置"
    ? ["配管を追加"]
    : ["長さを修正", "確認"];
}

// DDD。新規追加・長さ変更の両方で確認を取り直す。
// この教材では同一図面内の配管IDは一意とする。
function put(rows: Draft, p: Pipe): Draft {
  if (!Number.isFinite(p.m) || p.m <= 0) throw Error("長さが不正");
  const other = rows.filter(r => r.id !== p.id);
  return [...other, { ...p, source: "手動", checked: false }];
}

function check(rows: Draft, id: string): Draft {
  if (!rows.some(r => r.id === id)) throw Error("該当なし");
  return rows.map(r => r.id === id ? { ...r, checked: true } : r);
}

function finalize(rows: Draft, drawingReviewed: boolean) {
  if (!drawingReviewed) throw Error("原図を未照合");
  if (!rows.length || rows.some(r => !r.checked)) throw Error("未確認");
  if (new Set(rows.map(r => r.id)).size !== rows.length) throw Error("重複");
  if (rows.some(r => !Number.isFinite(r.m) || r.m <= 0)) throw Error("長さが不正");
  return { rows, totalM: rows.reduce((n, r) => n + r.m, 0) };
}

// 2. BDDの受け入れ例を固定入力で検証。モデルは呼ばない。
function testUC01() {
  // Given　原図にはA・Bがある。解析はAしか返さなかった。
  const raw = [{ id: "A", m: 10 }];
  const a = check(openDrawing(raw), "A");
  assert.throws(() => finalize(a, false), /原図を未照合/);
  // 照合済みの申告だけではBの漏れを防げない。現在の仕様の限界を再現。
  assert.equal(finalize(a, true).totalM, 10);
  assert.ok(actions("図面上の位置").includes("配管を追加"),
    "原図からBを追加できない");

  // When　担当者が原図からBを追加し、内容を確認する。
  const added = put(a, { id: "B", m: 22 });
  assert.throws(() => finalize(added, true), /未確認/);
  const ready = check(added, "B");
  const result = finalize(ready, true);

  // Then　合計に加えて、ID・長さ・由来を照合する。
  assert.equal(result.totalM, 32);
  const byId = [...result.rows].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(byId, [
    { id: "A", m: 10, source: "AI", checked: true },
    { id: "B", m: 22, source: "手動", checked: true }
  ]);
  assert.deepEqual(raw, [{ id: "A", m: 10 }]);

  // 検出が0件でも、原図を起点に最初の1本を追加できる。
  const first = put(openDrawing([]), { id: "A", m: 10 });
  assert.equal(first.length, 1);
  assert.equal(first[0]?.source, "手動");

  // 変更後は再確認が必要。同じBを二重に加算しない。
  const edited = put(ready, { id: "B", m: 23 });
  assert.throws(() => finalize(edited, true), /未確認/);
  assert.equal(finalize(check(edited, "B"), true).totalM, 33);
}

// 3. 評価ハーネス。正解は採点専用。アプリには渡さない。
const gold: readonly Pipe[] = [{ id: "A", m: 10 }, { id: "B", m: 22 }];

// 図面1枚の教材。IDの対応が既知で、長さは整数mとする。
function evaluate(raw: readonly Pipe[]) {
  const seen = new Set<string>();
  const errors: string[] = [];
  let found = 0;
  let exact = 0;
  for (const p of raw) {
    const truth = gold.find(g => g.id === p.id);
    if (!truth || seen.has(p.id)) {
      errors.push(p.id + " 余分な検出");
      continue;
    }
    seen.add(p.id);
    found++;
    if (p.m === truth.m) exact++;
    else errors.push(p.id + " 期待" + truth.m + "m / 実際" + p.m + "m");
  }
  for (const g of gold) {
    if (!seen.has(g.id)) errors.push(g.id + " 未検出");
  }
  return {
    recall: found / gold.length,
    precision: raw.length ? found / raw.length : 0,
    exactRate: exact / gold.length,
    errors
  };
}

// 4. 開発ハーネスのうち、CIで実行する検査と失敗の報告。
const failures: string[] = [];
try {
  testUC01();
  console.log("UC-01 合格");
} catch (e) {
  failures.push("UC-01 " + String(e));
}

// 図面D-01の同じ版について、模擬出力を再生する。
const before = evaluate([{ id: "A", m: 10 }]);
const swapped = process.argv.includes("--swap");
const after = evaluate(swapped
  ? [{ id: "A", m: 22 }, { id: "B", m: 10 }]
  : [{ id: "A", m: 10 }, { id: "B", m: 22 }]);
console.log("D-01 変更前", before, "変更後", after);

// この教材では3指標のどれかが下がれば停止。
if (after.recall < before.recall ||
    after.precision < before.precision ||
    after.exactRate < before.exactRate) {
  failures.push("D-01 評価悪化 " + after.errors.join(" / "));
}
for (const message of failures) console.error(message);
if (failures.length) process.exitCode = 1;
