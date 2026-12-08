/**
 * よくあるエラーへの、初心者向けの日本語の補足。
 * 本物のエラーメッセージは隠さずに見せ（エラーを読む力を育てる）、その横にこの補足を表示する。
 */
import type { ErrorHint, RunStatus } from './runner-types'

const FULL_WIDTH = /[（）｛｝［］：；，。．＝＋－＊／”’“‘＜＞　！？＃％＆｜]/

function fullWidthHint(): ErrorHint {
  return {
    title: '全角の文字が混ざっています',
    body: 'コードの記号（かっこ・コロン・引用符・スペースなど）は半角で入力します。日本語入力をオフにして打ち直しましょう。文字列やコメントの中なら全角でも大丈夫です。'
  }
}

// ---------- Python ----------

export function pythonHint(type: string, message: string): ErrorHint | null {
  if (
    /invalid character|non-printable character U\+3000|U\+FF/.test(message) ||
    FULL_WIDTH.test(message)
  ) {
    return fullWidthHint()
  }
  switch (type) {
    case 'IndentationError':
    case 'TabError':
      if (message.includes('expected an indented block')) {
        return {
          title: 'ブロックの中身がインデントされていません',
          body: 'if・for・def などの行（末尾が「:」）の次の行は、半角スペース 4 つ分下げて書きます。'
        }
      }
      if (message.includes('unexpected indent')) {
        return {
          title: '余分なインデントがあります',
          body: 'ブロックの始まり（「:」で終わる行）ではないのに、行の先頭に空白が入っています。行頭の空白を消しましょう。'
        }
      }
      return {
        title: 'インデント（行頭の空白）がそろっていません',
        body: '同じブロックの行は、行頭の空白の数をそろえます。タブとスペースを混ぜず、半角スペース 4 つ単位で書きましょう。'
      }
    case 'SyntaxError':
      if (/was never closed|unmatched|does not match opening/.test(message)) {
        return {
          title: 'かっこの数が合っていません',
          body: '( と ) 、[ と ]、{ と } が同じ数だけあるか確かめましょう。エラーの行より前の行で閉じ忘れていることもあります。'
        }
      }
      if (message.includes("expected ':'")) {
        return {
          title: '行末の「:」がありません',
          body: 'if・elif・else・for・while・def の行の最後には、半角のコロン「:」が必要です。'
        }
      }
      if (/unterminated (triple-quoted )?string/.test(message)) {
        return {
          title: '文字列の引用符が閉じていません',
          body: '文字列は " または \' で始めて、同じ記号で閉じます。閉じる引用符を忘れていないか確かめましょう。'
        }
      }
      if (message.includes("'=' ") || message.includes('Maybe you meant')) {
        return {
          title: '書き方が正しくありません',
          body: '比べるときは ==、代入するときは = を使います。エラーの行と、その前の行を確かめましょう。'
        }
      }
      return {
        title: '文法エラー（書き方の誤り）',
        body: 'Python として読めない書き方があります。エラーの行と、その直前の行で、かっこ・コロン・引用符・カンマを確かめましょう。'
      }
    case 'NameError': {
      const name = /name '([^']+)' is not defined/.exec(message)?.[1]
      return {
        title: `「${name ?? '名前'}」が見つかりません`,
        body: 'よくある原因は、(1) 名前のつづりや大文字・小文字の違い、(2) 変数を作る前に使っている、(3) 文字列の引用符を付け忘れている、の 3 つです。'
      }
    }
    case 'TypeError':
      if (
        /can only concatenate str|must be str, not|unsupported operand type\(s\) for \+: 'int' and 'str'/.test(
          message
        )
      ) {
        return {
          title: '文字列と数値をそのまま + でつなげることはできません',
          body: '数値を str() で文字列に変換するか、f"{変数}" のような f 文字列を使いましょう。'
        }
      }
      if (/missing \d+ required positional argument/.test(message)) {
        return {
          title: '関数に渡す値（引数）が足りません',
          body: '関数を定義したときの引数の数と、呼び出すときに渡す値の数が同じか確かめましょう。'
        }
      }
      if (/takes \d+ positional arguments? but \d+ (was|were) given/.test(message)) {
        return {
          title: '関数に渡す値（引数）が多すぎます',
          body: '関数を定義したときの引数の数と、呼び出すときに渡す値の数が同じか確かめましょう。'
        }
      }
      if (message.includes('object is not callable')) {
        return {
          title: '関数ではないものを呼び出しています',
          body: '名前の後ろに ( ) を付けると関数の呼び出しになります。変数名が関数名（print・input など）と同じになっていないか確かめましょう。'
        }
      }
      return {
        title: '値の種類（型）が合っていません',
        body: 'その操作に使えない種類の値を使っています。数値・文字列・リストなど、値の種類を確かめましょう。type(値) で種類を調べられます。'
      }
    case 'ValueError':
      if (message.includes('invalid literal for int()')) {
        return {
          title: '数字ではない文字列を int() で変換しようとしました',
          body: 'int() に渡せるのは "123" のような数字だけの文字列です。入力した値や、変換する文字列を確かめましょう。'
        }
      }
      return {
        title: '値が正しくありません',
        body: '種類は合っていますが、使えない値です。関数に渡している値を確かめましょう。'
      }
    case 'ZeroDivisionError':
      return {
        title: '0 で割り算をしました',
        body: '0 で割ることはできません。割る数が 0 になる場合を if で分けましょう。'
      }
    case 'IndexError':
      return {
        title: 'リストの範囲外の番号を指定しました',
        body: '番号（インデックス）は 0 から始まり、最後は「要素数 - 1」です。len() で要素数を確かめましょう。'
      }
    case 'KeyError':
      return {
        title: '辞書にそのキーがありません',
        body: 'キーのつづりを確かめるか、in でキーがあるか調べてから取り出しましょう。get() を使うと、無いときの値を決められます。'
      }
    case 'AttributeError':
      return {
        title: 'その値には、その名前のメソッド・属性がありません',
        body: 'メソッド名のつづりと、値の種類（文字列・リストなど）を確かめましょう。'
      }
    case 'EOFError':
      return {
        title: '入力が足りません',
        body: 'input() で読み取る値がもうありません。実行する前に「標準入力」の欄に、input() の数だけ 1 行ずつ値を書いておきましょう。'
      }
    case 'RecursionError':
      return {
        title: '関数の呼び出しが深くなりすぎました',
        body: '関数が自分自身を呼び出し続けて終わらなくなっています。終わる条件（ベースケース）があるか確かめましょう。'
      }
    case 'ModuleNotFoundError':
    case 'ImportError':
      return {
        title: 'そのモジュールは使えません',
        body: 'このアプリでは Python の標準ライブラリが使えます。インターネットが必要なモジュール（requests など）は使えません。名前のつづりも確かめましょう。'
      }
    case 'FileNotFoundError':
    case 'PermissionError':
    case 'OSError':
      return {
        title: 'ファイルが見つかりません',
        body: '安全のため、このアプリの Python はパソコンのファイルを読み書きできません（アプリ内の仮想的な場所だけを使います）。'
      }
    case 'MemoryError':
      return {
        title: 'メモリが足りなくなりました',
        body: 'とても大きなリストや文字列を作っていないか、終わらない繰り返しで値を増やし続けていないか確かめましょう。'
      }
    default:
      return null
  }
}

// ---------- Java ----------

/** javac の診断コード（例: compiler.err.cant.resolve.location）から補足を選ぶ */
export function javaCompileHint(code: string, message: string): ErrorHint | null {
  // javac のメッセージは日本語なので、全角の判定は診断コードだけで行う
  if (code === 'compiler.err.illegal.char') return fullWidthHint()
  if (code.startsWith('compiler.err.cant.resolve')) {
    return {
      title: '名前（シンボル）が見つかりません',
      body: 'Java は大文字・小文字を区別します。つづり（例: System・String は大文字で始まる）、変数を宣言する前に使っていないか、を確かめましょう。'
    }
  }
  switch (code) {
    case 'compiler.err.expected':
    case 'compiler.err.expected2':
    case 'compiler.err.expected3':
      if (message.includes("';'")) {
        return {
          title: '文の終わりの「;」がありません',
          body: 'Java では文の最後に半角のセミコロン「;」が必要です。エラーの行か、その直前の行の末尾を確かめましょう。'
        }
      }
      return {
        title: '必要な記号がありません',
        body: 'かっこ・セミコロン・カンマなどが足りません。エラーの位置の直前を確かめましょう。'
      }
    case 'compiler.err.premature.eof':
      return {
        title: '「}」が足りません',
        body: '{ と } の数が合っていません。メソッドやクラス、if・for の { に対応する } があるか確かめましょう。'
      }
    case 'compiler.err.unclosed.str.lit':
      return {
        title: '文字列の「"」が閉じていません',
        body: '文字列は " で始めて " で閉じます。閉じる " を忘れていないか確かめましょう。'
      }
    case 'compiler.err.prob.found.req':
      return {
        title: '型が合っていません',
        body: '変数の型と、代入しようとしている値の型が違います。例えば int の変数に文字列は入りません。小数を int に入れるには (int) で変換します。'
      }
    case 'compiler.err.var.might.not.have.been.initialized':
      return {
        title: '変数に値が入っていない可能性があります',
        body: '変数を使う前に、必ず値を代入しましょう（例: int count = 0;）。'
      }
    case 'compiler.err.missing.ret.stmt':
      return {
        title: 'return 文がありません',
        body: '戻り値の型が void 以外のメソッドは、どの道筋でも最後に return で値を返す必要があります。'
      }
    case 'compiler.err.not.stmt':
      return {
        title: '文として成り立っていません',
        body: '値だけを書いた行や、= と == の書き間違いがないか確かめましょう。'
      }
    case 'compiler.err.class.public.should.be.in.file':
      return {
        title: 'クラス名とファイル名が違います',
        body: 'public なクラスの名前は、ファイル名（このアプリでは Main）と同じにします。'
      }
    case 'compiler.err.already.defined':
      return {
        title: '同じ名前が 2 回定義されています',
        body: '同じ範囲で同じ名前の変数やメソッドを 2 回宣言しています。片方の名前を変えるか、2 回目の型の指定を消しましょう。'
      }
    case 'compiler.err.cant.apply.symbol':
    case 'compiler.err.cant.apply.symbols':
      return {
        title: 'メソッドに渡す値が合っていません',
        body: 'メソッドに渡す値（引数）の数と型が、定義と合っているか確かめましょう。'
      }
    case 'compiler.err.unreachable.stmt':
      return {
        title: '実行されることのない文があります',
        body: 'return・break の後ろに書いた文は実行されません。不要なら消し、必要なら位置を移しましょう。'
      }
    case 'compiler.err.illegal.start.of.expr':
    case 'compiler.err.illegal.start.of.type':
      return {
        title: '書き方が正しくありません',
        body: 'かっこの閉じ忘れや、メソッドの外に文を書いていないかを確かめましょう。'
      }
    default:
      return null
  }
}

/** 実行時の例外（標準エラー出力の内容）から補足を選ぶ */
export function javaRuntimeHint(stderr: string): ErrorHint | null {
  const m = /Exception in thread "[^"]*" ([\w.$]+)(?::\s*(.*))?/.exec(stderr)
  const type =
    m?.[1]?.split('.').pop() ?? (stderr.includes('StackOverflowError') ? 'StackOverflowError' : '')
  switch (type) {
    case 'ArithmeticException':
      return {
        title: '0 で割り算をしました',
        body: '整数を 0 で割ることはできません。割る数が 0 になる場合を if で分けましょう。'
      }
    case 'ArrayIndexOutOfBoundsException':
    case 'StringIndexOutOfBoundsException':
    case 'IndexOutOfBoundsException':
      return {
        title: '範囲外の番号を指定しました',
        body: '番号（インデックス）は 0 から始まり、最後は「長さ - 1」です。配列は length、文字列は length()、リストは size() で長さを確かめましょう。'
      }
    case 'NullPointerException':
      return {
        title: '中身が null の変数を使いました',
        body: '値が入っていない（null の）変数のメソッドを呼び出しています。使う前に値を代入しているか確かめましょう。'
      }
    case 'NumberFormatException':
      return {
        title: '数字ではない文字列を数値に変換しようとしました',
        body: 'Integer.parseInt() に渡せるのは "123" のような数字だけの文字列です。'
      }
    case 'InputMismatchException':
      return {
        title: '入力の種類が合っていません',
        body: 'nextInt() で読み取ろうとした入力が数字ではありません。「標準入力」の欄の値を確かめましょう。'
      }
    case 'NoSuchElementException':
      return {
        title: '入力が足りません',
        body: 'Scanner で読み取る値がもうありません。実行する前に「標準入力」の欄に、読み取る数だけ値を書いておきましょう。'
      }
    case 'StackOverflowError':
      return {
        title: 'メソッドの呼び出しが深くなりすぎました',
        body: 'メソッドが自分自身を呼び出し続けて終わらなくなっています。終わる条件があるか確かめましょう。'
      }
    case 'ClassCastException':
      return {
        title: '型の変換ができません',
        body: '変換できない型にキャストしようとしています。値の実際の型を確かめましょう。'
      }
    default:
      return null
  }
}

/** エラーの種類によらない補足（制限時間・出力の上限など） */
export function statusHint(status: RunStatus): ErrorHint | null {
  switch (status) {
    case 'timeout':
      return {
        title: '処理が終わりませんでした',
        body: '無限ループになっていないか確かめましょう。while の条件がいつか偽になるか、繰り返しの中で変数が変わっているかを見直します。入力を待っている場合は「標準入力」の欄に値を書いてください。'
      }
    case 'output_exceeded':
      return {
        title: '出力が多すぎます',
        body: 'print の繰り返しが止まらなくなっていないか確かめましょう。'
      }
    case 'memory_exceeded':
      return {
        title: 'メモリが足りなくなりました',
        body: 'とても大きな配列やリストを作っていないか、繰り返しで要素を増やし続けていないか確かめましょう。'
      }
    default:
      return null
  }
}
