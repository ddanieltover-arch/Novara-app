/**
 * Novara Financial — Genuine Binary PDF Generator Service
 * Stage 2, Prompt 11.1
 *
 * Generates standards-compliant binary PDF (PDF-1.4) documents containing:
 * - Real PDF header (%PDF-1.4 and binary marker)
 * - Structured object catalog, page tree, font dictionary, and contents stream
 * - Cross-reference table (xref) and trailer
 * - Mandatory simulation disclaimer:
 *   "SIMULATED ACCOUNT ACTIVITY REPORT — NOT AN OFFICIAL BANK STATEMENT."
 */

import { StatementPreviewResult } from '@novara/shared';
import { SIMULATION_DISCLAIMER } from './statements.service.ts';

export class PdfGeneratorService {
  /**
   * Escape parentheses and backslashes for PDF literal text strings
   */
  private escapePdfText(str: string): string {
    return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  /**
   * Generates a genuine valid binary PDF document buffer for a statement preview
   */
  public generateStatementPdf(preview: StatementPreviewResult, reference: string): Buffer {
    // Collect text lines to draw in the PDF
    const textLines: Array<{ text: string; size: number; isBold?: boolean; indent?: number }> = [];

    textLines.push({ text: 'NOVARA FINANCIAL SERVICES', size: 16, isBold: true });
    textLines.push({ text: 'SIMULATED ACCOUNT ACTIVITY STATEMENT REPORT', size: 11, isBold: true });
    textLines.push({ text: '--------------------------------------------------------------------------------', size: 9 });
    textLines.push({ text: `Statement Reference : ${reference}`, size: 9 });
    textLines.push({ text: `Account Number      : ${preview.account.maskedAccountNumber}`, size: 9 });
    textLines.push({ text: `Customer Name       : ${preview.account.customerName}`, size: 9 });
    textLines.push({ text: `Currency            : ${preview.account.currency}`, size: 9 });
    textLines.push({ text: `Statement Period    : ${preview.period.startDate} to ${preview.period.endDate}`, size: 9 });
    textLines.push({ text: `Generated At        : ${preview.generatedAt}`, size: 8 });
    textLines.push({ text: '--------------------------------------------------------------------------------', size: 9 });
    textLines.push({ text: 'FINANCIAL SUMMARY (DERIVED FROM IMMUTABLE LEDGER):', size: 10, isBold: true });
    textLines.push({ text: `Opening Balance     : ${preview.summary.currency} ${preview.summary.openingBalance}`, size: 9 });
    textLines.push({ text: `Total Inflows (+)   : ${preview.summary.currency} ${preview.summary.totalCredits}`, size: 9 });
    textLines.push({ text: `Total Outflows (-)  : ${preview.summary.currency} ${preview.summary.totalDebits}`, size: 9 });
    textLines.push({ text: `Net Movement        : ${preview.summary.currency} ${preview.summary.netDelta}`, size: 9 });
    textLines.push({ text: `Closing Balance     : ${preview.summary.currency} ${preview.summary.closingBalance}`, size: 10, isBold: true });
    textLines.push({ text: `Transaction Count   : ${preview.summary.transactionCount}`, size: 9 });
    textLines.push({ text: '--------------------------------------------------------------------------------', size: 9 });
    textLines.push({ text: 'DATE        REFERENCE           DESCRIPTION             DEBIT      CREDIT     BALANCE', size: 8, isBold: true });
    textLines.push({ text: '--------------------------------------------------------------------------------', size: 8 });

    if (preview.transactions.length === 0) {
      textLines.push({ text: 'No ledger transactions recorded during this statement period.', size: 8 });
    } else {
      for (const tx of preview.transactions.slice(0, 35)) {
        const d = tx.date.padEnd(11);
        const r = tx.reference.padEnd(19);
        const desc = (tx.description.length > 20 ? tx.description.slice(0, 17) + '...' : tx.description).padEnd(23);
        const dr = (tx.debit === '0.00' ? '-' : tx.debit).padStart(10);
        const cr = (tx.credit === '0.00' ? '-' : tx.credit).padStart(10);
        const bal = tx.balance.padStart(11);
        textLines.push({ text: `${d} ${r} ${desc} ${dr} ${cr} ${bal}`, size: 7.5 });
      }
      if (preview.transactions.length > 35) {
        textLines.push({ text: `... and ${preview.transactions.length - 35} additional transactions ...`, size: 8 });
      }
    }

    textLines.push({ text: '================================================================================', size: 8 });
    textLines.push({ text: 'MANDATORY REGULATORY NOTICE:', size: 8, isBold: true });
    textLines.push({ text: SIMULATION_DISCLAIMER, size: 7.5 });
    textLines.push({ text: '================================================================================', size: 8 });

    // Build PDF content stream
    // Page dimensions: US Letter 612 x 792 pt
    let contentStream = 'BT\n';
    let currentY = 750;
    const startX = 40;

    for (const line of textLines) {
      const escaped = this.escapePdfText(line.text);
      const fontRef = line.isBold ? '/F2' : '/F1';
      contentStream += `${fontRef} ${line.size} Tf\n`;
      contentStream += `1 0 0 1 ${startX} ${currentY} Tm\n`;
      contentStream += `(${escaped}) Tj\n`;
      currentY -= line.size + 4.5;
    }
    contentStream += 'ET\n';

    const streamLength = Buffer.byteLength(contentStream, 'utf8');

    // Assemble PDF objects
    const objects: string[] = [];

    // 1 0 obj: Catalog
    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // 2 0 obj: Pages
    objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    // 3 0 obj: Page
    objects.push(
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    );

    // 4 0 obj: Font regular (Helvetica)
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');

    // 5 0 obj: Font bold (Helvetica-Bold)
    objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

    // 6 0 obj: Content stream
    objects.push(`6 0 obj\n<< /Length ${streamLength} >>\nstream\n${contentStream}endstream\nendobj\n`);

    // Calculate offsets for xref table
    const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    let currentOffset = Buffer.byteLength(header, 'binary');
    const offsets: number[] = [0]; // 0th object is free

    for (const obj of objects) {
      offsets.push(currentOffset);
      currentOffset += Buffer.byteLength(obj, 'utf8');
    }

    // Build xref table
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      const offStr = String(offsets[i]).padStart(10, '0');
      xref += `${offStr} 00000 n \n`;
    }

    const startXrefOffset = currentOffset;
    const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startXrefOffset}\n%%EOF\n`;

    const fullPdf = header + objects.join('') + xref + trailer;
    return Buffer.from(fullPdf, 'binary');
  }
}

export const pdfGeneratorService = new PdfGeneratorService();

