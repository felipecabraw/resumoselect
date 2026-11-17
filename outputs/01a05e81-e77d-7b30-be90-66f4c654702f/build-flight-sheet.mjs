import fs from "node:fs/promises";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const outputDir = "C:/Users/Usuario/Documents/resumoselect/outputs/01a05e81-e77d-7b30-be90-66f4c654702f";
// Keep the wall-clock time in the workbook as America/Sao_Paulo time.
const searchTime = new Date("2026-09-01T17:20:34Z");

const googleUrls = {
  "2026-12-03|2026-12-07": "https://www.google.com/travel/flights/search?tfs=CBwQAhoqEgoyMDI2LTEyLTAzag0IAhIJL20vMDMwY3Jtcg0IAhIJL20vMDl3d2xqGioSCjIwMjYtMTItMDdqDQgDEgkvbS8wOXd3bGpyDQgCEgkvbS8wMzBjcm1AAUgBcAGCAQsI____________AZgBAQ&hl=pt-BR&curr=BRL",
  "2026-12-03|2026-12-08": "https://www.google.com/travel/flights/search?tfs=CBwQAhoqEgoyMDI2LTEyLTAzag0IAhIJL20vMDMwY3Jtcg0IAhIJL20vMDl3d2xqGioSCjIwMjYtMTItMDhqDQgDEgkvbS8wOXd3bGpyDQgCEgkvbS8wMzBjcm1AAUgBcAGCAQsI____________AZgBAQ&tfu=EgYIABAAGAA&hl=pt-BR&curr=BRL",
  "2026-12-04|2026-12-07": "https://www.google.com/travel/flights/search?tfs=CBwQAhoqEgoyMDI2LTEyLTA0ag0IAhIJL20vMDMwY3Jtcg0IAhIJL20vMDl3d2xqGioSCjIwMjYtMTItMDdqDQgDEgkvbS8wOXd3bGpyDQgCEgkvbS8wMzBjcm1AAUgBcAGCAQsI____________AZgBAQ&tfu=EgIIACIA&hl=pt-BR&curr=BRL",
  "2026-12-04|2026-12-08": "https://www.google.com/travel/flights/search?tfs=CBwQAhoqEgoyMDI2LTEyLTA0ag0IAhIJL20vMDMwY3Jtcg0IAhIJL20vMDl3d2xqGioSCjIwMjYtMTItMDhqDQgDEgkvbS8wOXd3bGpyDQgCEgkvbS8wMzBjcm1AAUgBcAGCAQsI____________AZgBAQ&tfu=EgIIACIA&hl=pt-BR&curr=BRL",
};

const officialLatam = "https://www.latamairlines.com/br/pt";
const rows = [
  [searchTime, new Date("2026-12-03T00:00:00"), new Date("2026-12-07T00:00:00"), "NAT → SSA", 1, "Econômica", 1145, "LATAM", "2 paradas", "12:25–22:35 (10h10); FOR e BSB", "Preço total de ida e volta; retorno não expandido nesta consulta", "1 bagagem de mão; despachada à parte", googleUrls["2026-12-03|2026-12-07"], officialLatam, "Observado no Google Flights; confirmação oficial pendente", "Google Flights classificou R$ 1.145 como preço baixo; tarifas de bagagem podem ser cobradas à parte."],
  [searchTime, new Date("2026-12-03T00:00:00"), new Date("2026-12-08T00:00:00"), "NAT → SSA", 1, "Econômica", 1145, "LATAM", "2 paradas", "12:25–22:35 (10h10); FOR e BSB", "05:30–11:40 (6h10); 1 parada em BSB", "1 bagagem de mão; despachada à parte", googleUrls["2026-12-03|2026-12-08"], officialLatam, "Observado no Google Flights; confirmação oficial pendente", "O redirecionamento para a LATAM foi testado nesta combinação e retornou Access Denied; não foi feita compra ou reserva."],
  [searchTime, new Date("2026-12-04T00:00:00"), new Date("2026-12-07T00:00:00"), "NAT → SSA", 1, "Econômica", 1145, "LATAM", "1 parada", "04:50–10:35 (5h45); 1h em BSB", "Preço total de ida e volta; retorno não expandido nesta consulta", "1 bagagem de mão; despachada à parte", googleUrls["2026-12-04|2026-12-07"], officialLatam, "Observado no Google Flights; confirmação oficial pendente", "Preço exibido pelo Google Flights; disponibilidade e valor podem mudar até a compra."],
  [searchTime, new Date("2026-12-04T00:00:00"), new Date("2026-12-08T00:00:00"), "NAT → SSA", 1, "Econômica", 1145, "LATAM", "1 parada", "04:50–10:35 (5h45); 1h em BSB", "05:30–11:40 (6h10); 1 parada em BSB", "1 bagagem de mão; despachada à parte", googleUrls["2026-12-04|2026-12-08"], officialLatam, "Observado no Google Flights; confirmação oficial pendente", "O Google Flights indicou R$ 1.145 como preço baixo e ofereceu reserva com LATAM; a página oficial retornou Access Denied."],
];

const workbook = Workbook.create();
const history = workbook.worksheets.add("Histórico");
const summary = workbook.worksheets.add("Resumo");

const headers = [[
  "Pesquisa em", "Ida", "Volta", "Rota", "Passageiros", "Cabine", "Menor preço (BRL)", "Companhia", "Escalas (ida)", "Ida observada", "Volta observada", "Bagagem", "Fonte da pesquisa", "Fonte oficial", "Status", "Observação",
]];
history.getRange("A1:P5").values = [...headers, ...rows];
history.freezePanes.freezeRows(1);
history.freezePanes.freezeColumns(4);
history.showGridLines = false;
history.getRange("A1:P1").format = {
  fill: "#E2E8F0",
  font: { bold: true, color: "#0F172A" },
  wrapText: true,
  horizontalAlignment: "center",
  verticalAlignment: "center",
};
history.getRange("A2:P5").format = { verticalAlignment: "center", wrapText: true };
history.getRange("A2:A5").format.numberFormat = "dd/mm/yyyy hh:mm";
history.getRange("B2:C5").format.numberFormat = "dd/mm/yyyy";
history.getRange("G2:G5").format.numberFormat = '"R$" #,##0';
history.getRange("A1:P5").format.borders = { preset: "all", style: "thin", color: "#CBD5E1" };
history.getRange("A1:P1").format.rowHeight = 36;
history.getRange("A2:P5").format.rowHeight = 58;
const widths = {
  A: 20, B: 12, C: 12, D: 13, E: 11, F: 14, G: 18, H: 12, I: 14, J: 34, K: 38, L: 28, M: 42, N: 30, O: 38, P: 55,
};
for (const [col, width] of Object.entries(widths)) history.getRange(`${col}:${col}`).format.columnWidth = width;
history.tables.add("A1:P5", true, "HistoricoCotacoes");

summary.mergeCells("A1:F1");
summary.getRange("A1").values = [["Controle de passagens — Natal (NAT) → Salvador (SSA)"]];
summary.getRange("A1:F1").format = { fill: "#F1F5F9", font: { bold: true, color: "#0F172A", size: 15 }, horizontalAlignment: "left", verticalAlignment: "center" };
summary.getRange("A1:F1").format.rowHeight = 30;
summary.getRange("A3:B7").values = [
  ["Última pesquisa registrada", null],
  ["Menor preço observado", null],
  ["Média geral", null],
  ["Limite indicativo (média - 15%)", null],
  ["Percentual de alerta", 0.15],
];
summary.getRange("B3:B6").formulas = [["=MAX('Histórico'!$A$2:$A$1000)"], ["=MIN('Histórico'!$G$2:$G$1000)"], ["=AVERAGE('Histórico'!$G$2:$G$1000)"], ["=B5*(1-$B$7)"]];
summary.getRange("A3:A7").format = { fill: "#F8FAFC", font: { bold: true, color: "#334155" } };
summary.getRange("B3:B7").format = { fill: "#FFFFFF", font: { bold: true, color: "#0F172A" } };
summary.getRange("B3").format.numberFormat = "dd/mm/yyyy hh:mm";
summary.getRange("B4:B6").format.numberFormat = '"R$" #,##0';
summary.getRange("B7").format.numberFormat = "0%";
summary.getRange("A3:B7").format.borders = { preset: "all", style: "thin", color: "#CBD5E1" };

summary.getRange("A9:E9").values = [["Ida", "Volta", "Média (R$)", "Menor (R$)", "Registros"]];
summary.getRange("A10:B13").values = [
  [new Date("2026-12-03T00:00:00"), new Date("2026-12-07T00:00:00")],
  [new Date("2026-12-03T00:00:00"), new Date("2026-12-08T00:00:00")],
  [new Date("2026-12-04T00:00:00"), new Date("2026-12-07T00:00:00")],
  [new Date("2026-12-04T00:00:00"), new Date("2026-12-08T00:00:00")],
];
summary.getRange("C10:E13").formulas = [
  ["=IF(E10=0,\"\",SUMIFS('Histórico'!$G$2:$G$1000,'Histórico'!$B$2:$B$1000,A10,'Histórico'!$C$2:$C$1000,B10)/E10)", "=IFERROR(MINIFS('Histórico'!$G$2:$G$1000,'Histórico'!$B$2:$B$1000,A10,'Histórico'!$C$2:$C$1000,B10),\"\")", "=COUNTIFS('Histórico'!$B$2:$B$1000,A10,'Histórico'!$C$2:$C$1000,B10)"],
  ["=IF(E11=0,\"\",SUMIFS('Histórico'!$G$2:$G$1000,'Histórico'!$B$2:$B$1000,A11,'Histórico'!$C$2:$C$1000,B11)/E11)", "=IFERROR(MINIFS('Histórico'!$G$2:$G$1000,'Histórico'!$B$2:$B$1000,A11,'Histórico'!$C$2:$C$1000,B11),\"\")", "=COUNTIFS('Histórico'!$B$2:$B$1000,A11,'Histórico'!$C$2:$C$1000,B11)"],
  ["=IF(E12=0,\"\",SUMIFS('Histórico'!$G$2:$G$1000,'Histórico'!$B$2:$B$1000,A12,'Histórico'!$C$2:$C$1000,B12)/E12)", "=IFERROR(MINIFS('Histórico'!$G$2:$G$1000,'Histórico'!$B$2:$B$1000,A12,'Histórico'!$C$2:$C$1000,B12),\"\")", "=COUNTIFS('Histórico'!$B$2:$B$1000,A12,'Histórico'!$C$2:$C$1000,B12)"],
  ["=IF(E13=0,\"\",SUMIFS('Histórico'!$G$2:$G$1000,'Histórico'!$B$2:$B$1000,A13,'Histórico'!$C$2:$C$1000,B13)/E13)", "=IFERROR(MINIFS('Histórico'!$G$2:$G$1000,'Histórico'!$B$2:$B$1000,A13,'Histórico'!$C$2:$C$1000,B13),\"\")", "=COUNTIFS('Histórico'!$B$2:$B$1000,A13,'Histórico'!$C$2:$C$1000,B13)"],
];
summary.getRange("A9:E9").format = { fill: "#E2E8F0", font: { bold: true, color: "#0F172A" }, wrapText: true, horizontalAlignment: "center" };
summary.getRange("A10:E13").format = { wrapText: true, verticalAlignment: "center" };
summary.getRange("A10:B13").format.numberFormat = "dd/mm/yyyy";
summary.getRange("C10:D13").format.numberFormat = '"R$" #,##0';
summary.getRange("A9:E13").format.borders = { preset: "all", style: "thin", color: "#CBD5E1" };
summary.getRange("A9:E9").format.rowHeight = 28;
summary.getRange("A10:E13").format.rowHeight = 24;
summary.getRange("A:A").format.columnWidth = 30;
summary.getRange("B:B").format.columnWidth = 16;
summary.getRange("C:D").format.columnWidth = 16;
summary.getRange("E:E").format.columnWidth = 12;
summary.getRange("A15:F16").merge(true);
summary.getRange("A15:F16").values = [["Critério inicial: a automação deve considerar preço baixo quando houver confirmação no site oficial e o valor ficar abaixo da média de referência. A planilha separa observação do Google Flights de confirmação oficial."], ["A pesquisa deve ser interrompida após 15/11/2026, data limite de compra informada."]];
summary.getRange("A15:F16").format = { fill: "#FFFBEB", font: { color: "#92400E", italic: true }, wrapText: true, verticalAlignment: "center" };
summary.getRange("A15:F16").format.rowHeight = 34;
summary.showGridLines = false;

const check = await workbook.inspect({ kind: "region", sheetId: "Resumo", range: "A1:F16", maxChars: 6000, tableMaxRows: 20, tableMaxCols: 8 });
console.log(check.ndjson);
const errors = await workbook.inspect({ kind: "match", searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A", options: { useRegex: true, maxResults: 100 }, summary: "final formula error scan" });
console.log(errors.ndjson);
const preview = await workbook.render({ sheetName: "Resumo", range: "A1:F16", scale: 1, format: "png" });
await fs.writeFile(`${outputDir}/preview-resumo.png`, new Uint8Array(await preview.arrayBuffer()));
const previewHistory = await workbook.render({ sheetName: "Histórico", range: "A1:P5", scale: 1, format: "png" });
await fs.writeFile(`${outputDir}/preview-historico.png`, new Uint8Array(await previewHistory.arrayBuffer()));
const xlsx = await SpreadsheetFile.exportXlsx(workbook);
await xlsx.save(`${outputDir}/historico-passagens.xlsx`);
console.log(`EXPORTED ${outputDir}/historico-passagens.xlsx`);
