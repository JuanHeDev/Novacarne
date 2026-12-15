// Bundle de exceljs para React Native: Metro resuelve el main (Node) sin esto.
declare module 'exceljs/dist/exceljs.min.js' {
  export { default } from 'exceljs';
}
