// Vite の特別な import（?raw・?worker）の型。import を書かない（グローバルな宣言にする）ためファイルを分けている

declare module '*?raw' {
  const content: string
  export default content
}

declare module '*?worker' {
  const WorkerConstructor: new () => Worker
  export default WorkerConstructor
}
