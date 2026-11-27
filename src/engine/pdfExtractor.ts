import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_PDF_PAGES = 30;

export interface ExtractedPdfPage {
  url: string;
  blob: Blob;
  pageNumber: number;
  name: string;
}

export interface PdfExtractionResult {
  pages: ExtractedPdfPage[];
  totalPagesInFile: number;
  truncated: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to render PDF page to image blob.'));
        }
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Loads a user-uploaded PDF file locally in the browser and renders each page
 * into a crisp high-resolution image Blob/ObjectURL ready for Tablet, Book, and Scroll modes.
 */
export async function extractPdfPagesAsImages(
  file: File,
  onProgress?: (current: number, total: number) => void
): Promise<PdfExtractionResult> {
  const buffer = await file.arrayBuffer();
  const baseName = file.name.replace(/\.pdf$/i, '') || 'PDF';

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  });

  const pdfDoc = await loadingTask.promise;

  try {
    const totalPagesInFile = pdfDoc.numPages;
    const targetCount = Math.min(totalPagesInFile, MAX_PDF_PAGES);
    const pages: ExtractedPdfPage[] = [];

    for (let pageNum = 1; pageNum <= targetCount; pageNum++) {
      onProgress?.(pageNum, targetCount);

      const page = await pdfDoc.getPage(pageNum);
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const longEdge = Math.max(baseViewport.width, baseViewport.height, 1);
        const renderScale = clamp(1440 / longEdge, 1.2, 2.5);
        const viewport = page.getViewport({ scale: renderScale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        await page.render({
          canvas,
          viewport,
          background: '#FFFFFF',
        }).promise;

        const blob = await canvasToJpegBlob(canvas, 0.92);
        const url = URL.createObjectURL(blob);

        pages.push({
          url,
          blob,
          pageNumber: pageNum,
          name: `${baseName} · P${pageNum}`,
        });

        // Release canvas backing store promptly
        canvas.width = 0;
        canvas.height = 0;
      } finally {
        page.cleanup();
      }
    }

    return {
      pages,
      totalPagesInFile,
      truncated: totalPagesInFile > MAX_PDF_PAGES,
    };
  } finally {
    await pdfDoc.cleanup();
    await loadingTask.destroy();
  }
}
