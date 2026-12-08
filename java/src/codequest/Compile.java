package codequest;

import java.io.IOException;
import java.io.StringWriter;
import java.lang.classfile.Attributes;
import java.lang.classfile.ClassFile;
import java.lang.classfile.ClassModel;
import java.lang.classfile.CodeElement;
import java.lang.classfile.MethodModel;
import java.lang.classfile.attribute.SourceFileAttribute;
import java.lang.classfile.constantpool.ClassEntry;
import java.lang.classfile.constantpool.LoadableConstantEntry;
import java.lang.classfile.constantpool.MemberRefEntry;
import java.lang.classfile.constantpool.MethodHandleEntry;
import java.lang.classfile.instruction.ConstantInstruction;
import java.lang.classfile.instruction.FieldInstruction;
import java.lang.classfile.instruction.InvokeDynamicInstruction;
import java.lang.classfile.instruction.InvokeInstruction;
import java.lang.classfile.instruction.LineNumber;
import java.lang.classfile.instruction.NewMultiArrayInstruction;
import java.lang.classfile.instruction.NewObjectInstruction;
import java.lang.classfile.instruction.NewReferenceArrayInstruction;
import java.lang.classfile.instruction.TypeCheckInstruction;
import java.lang.reflect.AccessFlag;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;

/**
 * 学習者のコードをコンパイルし、使ってよい API だけを使っているか（Policy）を検査する。
 * ユーザーのコードはここでは実行しない。結果は JSON 1 行で標準出力に書く。
 *
 * 使い方: java -cp java-tools codequest.Compile <ソースのフォルダ> <クラスファイルの出力先>
 */
public final class Compile {
    private Compile() {}

    public static void main(String[] args) throws IOException {
        if (args.length != 2) {
            System.err.println("usage: Compile <srcDir> <outDir>");
            System.exit(2);
        }
        Path src = Path.of(args[0]);
        Path out = Path.of(args[1]);
        Files.createDirectories(out);
        Map<String, Object> result = new LinkedHashMap<>();
        List<Map<String, Object>> diagnostics = compile(src, out, result);
        result.put("diagnostics", diagnostics);
        boolean ok = diagnostics.stream().noneMatch(d -> "error".equals(d.get("severity")));
        List<Map<String, Object>> violations = ok ? verify(out) : List.of();
        result.put("violations", violations);
        result.put("ok", ok && violations.isEmpty());
        System.out.write((Json.write(result) + "\n").getBytes(StandardCharsets.UTF_8));
        System.out.flush();
    }

    private static List<Map<String, Object>> compile(Path src, Path out, Map<String, Object> result) throws IOException {
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        DiagnosticCollector<JavaFileObject> collector = new DiagnosticCollector<>();
        List<Path> sources;
        try (Stream<Path> s = Files.list(src)) {
            sources = s.filter(p -> p.toString().endsWith(".java")).sorted().toList();
        }
        StringWriter text = new StringWriter();
        try (StandardJavaFileManager fm = compiler.getStandardFileManager(collector, Locale.JAPANESE, StandardCharsets.UTF_8)) {
            List<String> options = List.of(
                "-d", out.toString(),
                "-proc:none",          // 注釈処理（任意のコードの実行）を無効にする
                "-implicit:none",
                "-encoding", "UTF-8",
                "-g",                  // 行番号を残す（エラー位置の表示と検査に使う）
                "-Xmaxerrs", "30",
                "-Xlint:-options"
            );
            JavaCompiler.CompilationTask task = compiler.getTask(
                text, fm, collector, options, null, fm.getJavaFileObjectsFromPaths(sources));
            task.setLocale(Locale.JAPANESE);
            task.call();
        }
        List<Map<String, Object>> list = new ArrayList<>();
        StringBuilder formatted = new StringBuilder(text.toString());
        for (Diagnostic<? extends JavaFileObject> d : collector.getDiagnostics()) {
            if (d.getKind() == Diagnostic.Kind.NOTE) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            String file = d.getSource() == null ? null : Path.of(d.getSource().toUri()).getFileName().toString();
            String severity = d.getKind() == Diagnostic.Kind.ERROR ? "error" : "warning";
            m.put("file", file);
            m.put("line", d.getLineNumber() > 0 ? d.getLineNumber() : 1);
            if (d.getColumnNumber() > 0) m.put("column", d.getColumnNumber());
            m.put("severity", severity);
            m.put("code", d.getCode());
            String message = d.getMessage(Locale.JAPANESE);
            m.put("message", message);
            list.add(m);
            // javac と同じ形式の文章（ファイル:行: エラー: メッセージ）
            formatted.append(file == null ? "" : file + ":" + d.getLineNumber() + ": ")
                .append(severity.equals("error") ? "エラー: " : "警告: ")
                .append(message).append('\n');
            String line = sourceLine(d);
            if (line != null) {
                formatted.append(line).append('\n');
                if (d.getColumnNumber() > 0) {
                    formatted.append(caretPad(line, (int) d.getColumnNumber() - 1)).append("^\n");
                }
            }
        }
        result.put("text", formatted.toString());
        return list;
    }

    private static String sourceLine(Diagnostic<? extends JavaFileObject> d) {
        if (d.getSource() == null || d.getLineNumber() <= 0) return null;
        try {
            String content = d.getSource().getCharContent(true).toString();
            String[] lines = content.split("\r?\n", -1);
            int i = (int) d.getLineNumber() - 1;
            return i < lines.length ? lines[i] : null;
        } catch (IOException e) {
            return null;
        }
    }

    /**
     * ^ の位置を合わせる。タブはタブのまま、全角文字は全角スペース（半角 2 文字分）で埋める
     * （アプリのコード用フォントは全角がちょうど半角 2 文字分の幅）
     */
    private static String caretPad(String line, int column) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < column && i < line.length(); i++) {
            char c = line.charAt(i);
            sb.append(c == '\t' ? '\t' : isWide(c) ? '\u3000' : ' ');
        }
        return sb.toString();
    }

    private static boolean isWide(char c) {
        return (c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7A3)
            || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFF60)
            || (c >= 0xFFE0 && c <= 0xFFE6);
    }

    // ---------- バイトコードの検査 ----------

    private static List<Map<String, Object>> verify(Path out) throws IOException {
        List<ClassModel> models = new ArrayList<>();
        try (Stream<Path> s = Files.walk(out)) {
            for (Path p : s.filter(f -> f.toString().endsWith(".class")).sorted().toList()) {
                models.add(ClassFile.of().parse(Files.readAllBytes(p)));
            }
        }
        Set<String> userClasses = new HashSet<>();
        for (ClassModel cm : models) userClasses.add(cm.thisClass().asInternalName());

        List<Map<String, Object>> violations = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ClassModel cm : models) {
            String file = cm.findAttribute(Attributes.sourceFile())
                .map(SourceFileAttribute::sourceFile).map(e -> e.stringValue()).orElse(null);
            Reporter report = (denial, line) -> {
                if (denial == null) return;
                String key = file + ":" + line + ":" + denial.api();
                if (!seen.add(key)) return;
                Map<String, Object> v = new LinkedHashMap<>();
                v.put("file", file);
                v.put("line", line);
                v.put("api", denial.api());
                v.put("category", denial.category());
                v.put("message", denial.message());
                violations.add(v);
            };
            cm.superclass().ifPresent(sc -> report.add(Policy.checkClass(sc.asInternalName(), userClasses), 1));
            for (ClassEntry i : cm.interfaces()) report.add(Policy.checkClass(i.asInternalName(), userClasses), 1);
            for (MethodModel m : cm.methods()) {
                if (m.flags().has(AccessFlag.NATIVE)) {
                    report.add(new Policy.Denial("ネイティブコード・内部 API", "native メソッド " + m.methodName().stringValue()), 1);
                }
                m.code().ifPresent(code -> {
                    int line = 1;
                    for (CodeElement e : code) {
                        switch (e) {
                            case LineNumber ln -> line = ln.line();
                            case InvokeInstruction i -> report.add(Policy.checkMember(
                                i.owner().asInternalName(), i.name().stringValue(), i.type().stringValue(), userClasses), line);
                            case FieldInstruction f -> report.add(Policy.checkMember(
                                f.owner().asInternalName(), f.name().stringValue(), f.type().stringValue(), userClasses), line);
                            case NewObjectInstruction n -> report.add(Policy.checkClass(n.className().asInternalName(), userClasses), line);
                            case NewReferenceArrayInstruction n -> report.add(Policy.checkClass(n.componentType().asInternalName(), userClasses), line);
                            case NewMultiArrayInstruction n -> report.add(Policy.checkClass(n.arrayType().asInternalName(), userClasses), line);
                            case TypeCheckInstruction t -> report.add(Policy.checkClass(t.type().asInternalName(), userClasses), line);
                            case ConstantInstruction.LoadConstantInstruction c -> {
                                for (Policy.Denial d : checkConstant(c.constantEntry(), userClasses)) report.add(d, line);
                            }
                            case InvokeDynamicInstruction d -> {
                                MethodHandleEntry bsm = d.invokedynamic().bootstrap().bootstrapMethod();
                                report.add(Policy.checkBootstrap(bsm.reference().owner().asInternalName(),
                                    bsm.reference().name().stringValue()), line);
                                for (LoadableConstantEntry arg : d.invokedynamic().bootstrap().arguments()) {
                                    for (Policy.Denial x : checkConstant(arg, userClasses)) report.add(x, line);
                                }
                            }
                            default -> {}
                        }
                    }
                });
            }
        }
        return violations;
    }

    private static List<Policy.Denial> checkConstant(LoadableConstantEntry entry, Set<String> userClasses) {
        List<Policy.Denial> list = new ArrayList<>();
        switch (entry) {
            case ClassEntry c -> addIfDenied(list, Policy.checkClass(c.asInternalName(), userClasses));
            case MethodHandleEntry mh -> {
                MemberRefEntry ref = mh.reference();
                addIfDenied(list, Policy.checkMember(ref.owner().asInternalName(), ref.name().stringValue(),
                    ref.type().stringValue(), userClasses));
            }
            default -> {}
        }
        return list;
    }

    private static void addIfDenied(List<Policy.Denial> list, Policy.Denial d) {
        if (d != null) list.add(d);
    }

    @FunctionalInterface
    private interface Reporter {
        void add(Policy.Denial denial, int line);
    }
}
