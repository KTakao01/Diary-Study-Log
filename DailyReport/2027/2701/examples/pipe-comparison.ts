// 図面の版が変わると配管IDも変わる。例では同じ版のAを照合済み。
type Pipe = Readonly<{ pipeId: string; label: string }>;
type Estimate = Readonly<{ pipeId: string; runNo: number; lengthMm: number }>;
type Confirmation = Readonly<{
  pipeId: string; lengthMm: number; confirmedBy: string;
}>;

// 再解析が書き込めるのは推定履歴だけ。
function recordEstimate(history: readonly Estimate[], next: Estimate) {
  if (history.some(e => e.pipeId === next.pipeId && e.runNo === next.runNo)) {
    throw new Error("同じ配管・実行番号の推定値は登録済み");
  }
  return [...history, next];
}

// 画面では配管ごとにまとめる。実行番号の大きい推定を最新とする。
function pipeView(pipe: Pipe, history: readonly Estimate[], fixed?: Confirmation) {
  if (fixed && fixed.pipeId !== pipe.pipeId) throw new Error("別の配管の確定値");
  let latest: Estimate | undefined;
  for (const e of history) {
    if (e.pipeId !== pipe.pipeId) continue;
    if (!latest || e.runNo > latest.runNo) latest = e;
  }
  return {
    label: pipe.label,
    estimatedM: latest ? latest.lengthMm / 1000 : null,
    confirmedM: fixed ? fixed.lengthMm / 1000 : null,
    confirmedBy: fixed?.confirmedBy ?? null,
  };
}

const pipeA = { pipeId: "D02-v1-A", label: "配管A" };
const { pipeId } = pipeA;
const first = recordEstimate([], { pipeId, runNo: 1, lengthMm: 10000 });
// 積算側で原図照合・確認を終えた明細を読み込んだとする。
const fixedA: Confirmation = { pipeId, lengthMm: 12000, confirmedBy: "担当者01" };
const second = recordEstimate(first, { pipeId, runNo: 2, lengthMm: 11000 });
const view = pipeView(pipeA, second, fixedA);
console.log(view); // AI推定 11 m、確定 12 m、確定者 担当者01

// 以下は境界と表示の回帰テスト。失敗すれば例外で終了する。
function check(ok: boolean, message: string) {
  if (!ok) throw new Error(message);
}

function rejects(action: () => unknown): boolean {
  try { action(); } catch { return true; }
  return false;
}

check(first.length === 1 && second.length === 2 && second[0]?.lengthMm === 10000,
  "推定履歴を保持する");
check(view.estimatedM === 11 && view.confirmedM === 12 && fixedA.lengthMm === 12000
  && view.confirmedBy === "担当者01", "再解析しても確定明細を保つ");
check(pipeView(pipeA, second).confirmedM === null, "未確定を推定値で埋めない");
check(pipeView(pipeA, [], fixedA).estimatedM === null, "未検出を0 mにしない");
const other = { pipeId: "D02-v2-A", runNo: 3, lengthMm: 5000 };
check(pipeView(pipeA, [...second, other].reverse()).estimatedM === 11,
  "別版と到着順に影響されない");
check(rejects(() => pipeView(pipeA, second, { ...fixedA, pipeId: other.pipeId })),
  "別版の確定明細を混ぜない");
check(rejects(() => recordEstimate(second, { pipeId, runNo: 2, lengthMm: 9000 })),
  "複合主キーの重複を拒否する");
