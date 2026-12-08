package codequest;

import java.util.Set;

/**
 * 学習者のコードから呼び出してよい Java の API（許可リスト方式）。
 *
 * コンパイル後のクラスファイル（バイトコード）を検査し、ここで許可していないクラス・メソッドへの
 * 参照があれば実行しない。ソースの文字列検索と違い、別名や完全修飾名でもすり抜けられない。
 * OS サンドボックスと組み合わせる多層防御の 1 層（docs/decisions/0004-java-execution.md）。
 *
 * 方針: 学習に必要な標準ライブラリ（文字列・数値・コレクション・日時・標準入出力）は使える。
 * ファイル・ネットワーク・外部プログラム・リフレクション・ネイティブコード・スレッドの生成は使えない。
 */
final class Policy {
    private Policy() {}

    /** 拒否の理由（画面に出す日本語） */
    record Denial(String category, String api) {
        String message() {
            return api + " は、安全のためこのアプリでは使えません（" + category + "）";
        }
    }

    private static final Set<String> ALLOWED_PACKAGES = Set.of(
        "java/lang",
        "java/util",
        "java/util/function",
        "java/util/stream",
        "java/util/regex",
        "java/util/random",
        "java/util/concurrent/atomic",
        "java/math",
        "java/text",
        "java/time",
        "java/time/format",
        "java/time/temporal",
        "java/time/chrono"
    );

    /** 許可パッケージの中でも使えないクラス */
    private static final Set<String> DENIED_CLASSES = Set.of(
        "java/lang/ProcessBuilder",
        "java/lang/ProcessBuilder$Redirect",
        "java/lang/Process",
        "java/lang/ProcessHandle",
        "java/lang/ClassLoader",
        "java/lang/Module",
        "java/lang/ModuleLayer",
        "java/lang/Package",
        "java/lang/ThreadGroup",
        "java/lang/SecurityManager",
        "java/lang/StackWalker",
        "java/lang/InheritableThreadLocal",
        "java/util/ServiceLoader",
        "java/util/Timer",
        "java/util/TimerTask"
    );

    /** 許可パッケージ以外で使えるクラス（標準入出力と、その周辺だけ） */
    private static final Set<String> EXTRA_CLASSES = Set.of(
        "java/io/PrintStream",
        "java/io/PrintWriter",
        "java/io/InputStream",
        "java/io/OutputStream",
        "java/io/Reader",
        "java/io/Writer",
        "java/io/BufferedReader",
        "java/io/BufferedWriter",
        "java/io/InputStreamReader",
        "java/io/OutputStreamWriter",
        "java/io/StringReader",
        "java/io/StringWriter",
        "java/io/ByteArrayInputStream",
        "java/io/ByteArrayOutputStream",
        "java/io/Console",
        "java/io/Closeable",
        "java/io/Flushable",
        "java/io/Serializable",
        "java/io/IOException",
        "java/io/UncheckedIOException",
        "java/io/EOFException",
        "java/io/FileNotFoundException",
        "java/nio/charset/Charset",
        "java/nio/charset/StandardCharsets",
        "java/util/concurrent/ConcurrentHashMap",
        "java/util/concurrent/ConcurrentLinkedQueue",
        "java/util/concurrent/CopyOnWriteArrayList",
        "java/util/concurrent/TimeUnit",
        "java/util/concurrent/ThreadLocalRandom"
    );

    /**
     * ブートストラップメソッドとしてだけ使えるクラス（直接は呼べない）。
     * javac がラムダ式・文字列の連結・record・パターンの switch のために生成する呼び出し
     */
    private static final Set<String> BOOTSTRAP_ONLY = Set.of(
        "java/lang/invoke/LambdaMetafactory",
        "java/lang/invoke/StringConcatFactory",
        "java/lang/runtime/ObjectMethods",
        "java/lang/runtime/SwitchBootstraps"
    );

    /** System で使えるメンバー（環境変数・プロパティ・ライブラリの読み込み・入出力の差し替えは不可） */
    private static final Set<String> SYSTEM_MEMBERS = Set.of(
        "out", "err", "in", "currentTimeMillis", "nanoTime", "arraycopy", "identityHashCode",
        "lineSeparator", "exit", "gc", "console"
    );

    private static final Set<String> RUNTIME_MEMBERS = Set.of(
        "getRuntime", "availableProcessors", "freeMemory", "totalMemory", "maxMemory", "gc", "version"
    );

    /** Class で使えるメソッド（名前の取得など。リフレクションにつながるものは不可） */
    private static final Set<String> CLASS_MEMBERS = Set.of(
        "getName", "getSimpleName", "getTypeName", "isInstance", "cast", "toString", "hashCode",
        "equals", "isArray", "isEnum", "isRecord", "isInterface", "isPrimitive", "getComponentType",
        "desiredAssertionStatus", "getEnumConstants", "arrayType", "componentType", "descriptorString"
    );

    /** Thread で使えるメソッド（待つ・名前を見る程度。スレッドの生成と開始は不可） */
    private static final Set<String> THREAD_MEMBERS = Set.of(
        "sleep", "currentThread", "getName", "onSpinWait", "interrupted", "isInterrupted",
        "threadId", "getId", "interrupt", "toString", "isVirtual"
    );

    static String packageOf(String internalName) {
        int i = internalName.lastIndexOf('/');
        return i < 0 ? "" : internalName.substring(0, i);
    }

    private static String readable(String internalName) {
        return internalName.replace('/', '.').replace('$', '.');
    }

    private static String category(String internalName) {
        if (internalName.startsWith("java/net/") || internalName.startsWith("javax/net/")
            || internalName.startsWith("java/net/http/")) {
            return "ネットワーク";
        }
        if (internalName.startsWith("java/io/") || internalName.startsWith("java/nio/")
            || internalName.startsWith("java/util/zip/") || internalName.startsWith("java/util/jar/")
            || internalName.startsWith("java/util/prefs/") || internalName.startsWith("java/util/logging/")) {
            return "ファイルの読み書き";
        }
        if (internalName.startsWith("java/lang/Process") || internalName.equals("java/lang/Runtime")) {
            return "外部プログラムの実行";
        }
        if (internalName.startsWith("java/lang/reflect/") || internalName.startsWith("java/lang/invoke/")
            || internalName.equals("java/lang/Class") || internalName.equals("java/lang/ClassLoader")) {
            return "リフレクション";
        }
        if (internalName.startsWith("java/lang/foreign/") || internalName.startsWith("sun/")
            || internalName.startsWith("jdk/internal/")) {
            return "ネイティブコード・内部 API";
        }
        if (internalName.equals("java/lang/Thread") || internalName.startsWith("java/util/concurrent/")
            || internalName.equals("java/util/Timer")) {
            return "スレッドの作成";
        }
        return "このアプリの学習範囲外";
    }

    /** クラスへの参照（new・キャスト・継承など）を検査する */
    static Denial checkClass(String internalName, Set<String> userClasses) {
        String name = stripArray(internalName);
        if (name == null || userClasses.contains(name)) return null;
        if (BOOTSTRAP_ONLY.contains(name)) return new Denial(category(name), readable(name));
        if (EXTRA_CLASSES.contains(name)) return null;
        if (DENIED_CLASSES.contains(name)) return new Denial(category(name), readable(name));
        if (ALLOWED_PACKAGES.contains(packageOf(name))) return null;
        return new Denial(category(name), readable(name));
    }

    /** メソッドの呼び出し・フィールドの参照を検査する */
    static Denial checkMember(String owner, String name, String descriptor, Set<String> userClasses) {
        String cls = stripArray(owner);
        if (cls == null || userClasses.contains(cls)) return null;
        Denial byClass = checkClass(cls, userClasses);
        if (byClass != null) return byClass;
        String api = readable(cls) + "." + name;
        switch (cls) {
            case "java/lang/System" -> {
                if (!SYSTEM_MEMBERS.contains(name)) return new Denial(name.startsWith("get") ? "環境変数・システムの情報" : "このアプリの学習範囲外", api);
            }
            case "java/lang/Runtime" -> {
                if (!RUNTIME_MEMBERS.contains(name)) return new Denial("外部プログラムの実行", api);
            }
            case "java/lang/Class" -> {
                if (!CLASS_MEMBERS.contains(name)) return new Denial("リフレクション", api);
            }
            case "java/lang/Thread" -> {
                if (!THREAD_MEMBERS.contains(name)) return new Denial("スレッドの作成", api);
            }
            case "java/lang/Enum" -> {
                // valueOf(Class, String) は enum の valueOf のために javac が生成する
            }
            case "java/io/PrintStream", "java/io/PrintWriter", "java/util/Formatter" -> {
                // ファイル名・File を受け取るコンストラクタはファイルを作れてしまう
                if (name.equals("<init>") && (descriptor.startsWith("(Ljava/lang/String;")
                    || descriptor.contains("Ljava/io/File;"))) {
                    return new Denial("ファイルの読み書き", readable(cls) + " のファイル名を使うコンストラクタ");
                }
            }
            case "java/util/Scanner" -> {
                if (name.equals("<init>") && (descriptor.contains("Ljava/io/File;")
                    || descriptor.contains("Ljava/nio/file/Path;")
                    || descriptor.contains("Ljava/nio/channels/"))) {
                    return new Denial("ファイルの読み書き", "java.util.Scanner でファイルを読むこと");
                }
            }
            default -> {}
        }
        return null;
    }

    /** ラムダ式などのブートストラップメソッド */
    static Denial checkBootstrap(String owner, String name) {
        boolean ok = switch (owner) {
            case "java/lang/invoke/LambdaMetafactory" -> name.equals("metafactory") || name.equals("altMetafactory");
            case "java/lang/invoke/StringConcatFactory" -> name.equals("makeConcatWithConstants") || name.equals("makeConcat");
            case "java/lang/runtime/ObjectMethods" -> name.equals("bootstrap");
            case "java/lang/runtime/SwitchBootstraps" -> name.equals("typeSwitch") || name.equals("enumSwitch");
            default -> false;
        };
        return ok ? null : new Denial("リフレクション", readable(owner) + "." + name);
    }

    /** 配列の型記述（[Ljava/lang/String; など）から要素のクラス名を取り出す。基本型の配列は null */
    static String stripArray(String name) {
        int i = 0;
        while (i < name.length() && name.charAt(i) == '[') i++;
        if (i == 0) return name;
        String rest = name.substring(i);
        if (rest.startsWith("L") && rest.endsWith(";")) return rest.substring(1, rest.length() - 1);
        return null;
    }
}
