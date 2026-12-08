# CODE QUEST の Python 実行ハーネス（Pyodide 上で動く）。
# ユーザーのコードを新しい名前空間で実行し、エラー情報やテスト結果を JSON 文字列で返す。
# JavaScript とのやり取りは文字列だけにして、型の変換で迷わないようにしている。
import builtins
import json
import math
import sys
import traceback

FILENAME = "main.py"
_last_ns = None


def _user_tb(tb):
    """ハーネス自身のフレームを飛ばして、ユーザーのコードから始まるトレースバックにする"""
    while tb is not None and tb.tb_frame.f_code.co_filename != FILENAME:
        tb = tb.tb_next
    return tb


def _error_info(e):
    tb = _user_tb(e.__traceback__)
    text = "".join(traceback.format_exception(type(e), e, tb))
    line = None
    column = None
    if isinstance(e, SyntaxError) and e.filename == FILENAME:
        line, column = e.lineno, e.offset
    else:
        t = tb
        while t is not None:
            if t.tb_frame.f_code.co_filename == FILENAME:
                line = t.tb_lineno
            t = t.tb_next
    return {
        "type": type(e).__name__,
        "message": str(e),
        "traceback": text,
        "line": line,
        "column": column,
    }


def run_program(source):
    """ソースを新しい名前空間で実行する。結果は JSON 文字列。

    phase: None（正常終了）/ "compile"（文法エラー）/ "runtime"（実行時エラー）/ "interrupted"（停止）
    """
    global _last_ns
    ns = {"__name__": "__main__", "__builtins__": builtins}
    _last_ns = ns
    try:
        code = compile(source, FILENAME, "exec")
    except SyntaxError as e:  # IndentationError・TabError も含む
        return json.dumps({"phase": "compile", "error": _error_info(e)})
    try:
        exec(code, ns)
    except KeyboardInterrupt:
        return json.dumps({"phase": "interrupted", "error": None})
    except SystemExit as e:
        # exit() / sys.exit() は正常な終了として扱う（0 以外のコードはエラー）
        if e.code in (None, 0):
            return json.dumps({"phase": None, "error": None})
        return json.dumps({"phase": "runtime", "error": _error_info(e)})
    except BaseException as e:
        return json.dumps({"phase": "runtime", "error": _error_info(e)})
    finally:
        _flush()
    return json.dumps({"phase": None, "error": None})


def _flush():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.flush()
        except BaseException:
            pass


def _equal(actual, expected):
    """テストの比較。True と 1、"5" と 5、リストとタプルは区別し、小数は誤差を許す"""
    if isinstance(expected, bool) or isinstance(actual, bool):
        return type(actual) is type(expected) and actual == expected
    if isinstance(expected, float) or isinstance(actual, float):
        numbers = (int, float)
        if isinstance(actual, numbers) and isinstance(expected, numbers):
            return math.isclose(actual, expected, rel_tol=1e-9, abs_tol=1e-9)
        return False
    if type(actual) is not type(expected):
        return False
    if isinstance(expected, (list, tuple)):
        return len(actual) == len(expected) and all(
            _equal(a, b) for a, b in zip(actual, expected)
        )
    if isinstance(expected, dict):
        return actual.keys() == expected.keys() and all(
            _equal(actual[k], expected[k]) for k in expected
        )
    return actual == expected


def eval_expr_test(expr, expected_source):
    """直前の run_program の名前空間で式を評価し、期待値と比べる。結果は JSON 文字列"""
    try:
        expected = eval(expected_source, {"__builtins__": builtins})
    except BaseException as e:
        return json.dumps({"invalid": f"教材の期待値を評価できません: {type(e).__name__}: {e}"})
    try:
        actual = eval(compile(expr, "<test>", "eval"), _last_ns)
    except KeyboardInterrupt:
        _flush()
        return json.dumps({"interrupted": True})
    except BaseException as e:
        info = _error_info(e)
        return json.dumps(
            {
                "passed": False,
                "expected": repr(expected),
                "error": f"{type(e).__name__}: {e}",
                "errorType": type(e).__name__,
                "line": info["line"],
            }
        )
    finally:
        _flush()
    return json.dumps(
        {"passed": _equal(actual, expected), "expected": repr(expected), "actual": repr(actual)}
    )
