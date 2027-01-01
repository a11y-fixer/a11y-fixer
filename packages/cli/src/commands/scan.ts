import { Command } from 'commander';
import { scanSource, scanMarkdown, scanComponents, scanSensoryInstructions, scanVagueHeadings, scanErrorSuggestions, scanFakeTableCaptions, scanCharacterKeyShortcuts } from '@a11y-fixer/core';
import { scanPdf } from '@a11y-fixer/core/pdf';
import path from 'node:path';
import { printViolations } from './report.js';

export function scanCommand(): Command {
  return new Command('scan')
    .description('Scan a directory (or a PDF) for accessibility violations')
    .argument('[dir]', 'Directory to scan (omit when using --pdf)')
    .option('--static', 'Static JSX scan only (no browser required)', false)
    .option('--html', 'Scan static .html/.htm files with axe-core (requires puppeteer)', false)
    .option('--markdown', 'Also scan .md/.markdown/.mdx files (static source; no browser required)', false)
    .option('--components', 'Also scan component/template markup (.vue/.svelte/.astro, .hbs, .blade.php, Angular .component.html/.component.ts) with axe-core (requires puppeteer)', false)
    .option('--sensory', 'Also flag instructions relying solely on sensory characteristics (WCAG 1.3.3) in .html/.md files (static source; no browser required)', false)
    .option('--descriptive', 'Also flag vague headings/labels (WCAG 2.4.6) in .html/.jsx/.tsx/.md files — present but uninformative ("Section", "More") (static source; no browser required)', false)
    .option('--errors', 'Also flag form error messages that identify but do not suggest a fix (WCAG 3.3.3) in .html/.jsx/.tsx files — "Invalid"/"Required" without guidance (static source; no browser required)', false)
    .option('--tables', 'Also flag data tables that fake a caption (WCAG 1.3.1) in .html files — a bold banner row or adjacent bolded text instead of a real <caption> (static source; no browser required)', false)
    .option('--shortcuts', 'Also flag single-character key shortcuts without a modifier (WCAG 2.1.4) in .html/.js/.ts/.jsx/.tsx files — a speech/switch-user trap unless there is a turn-off/remap control (static source; no browser required)', false)
    .option('--url <url>', 'URL to scan with axe-core (requires puppeteer)')
    .option('--pdf <file>', 'Scan a PDF file for PDF/UA accessibility violations (no browser required)')
    .option('--concurrency <n>', 'Parallel scan concurrency', '4')
    .action(async (dir: string | undefined, opts: { static: boolean; html: boolean; markdown: boolean; components: boolean; sensory: boolean; descriptive: boolean; errors: boolean; tables: boolean; shortcuts: boolean; url?: string; pdf?: string; concurrency: string }) => {
      if (opts.pdf) {
        const pdfPath = path.resolve(opts.pdf);
        console.log(`Scanning ${pdfPath} (PDF)...`);
        const violations = await scanPdf(pdfPath);
        if (violations.length === 0) {
          console.log('No accessibility violations found.');
          return;
        }
        console.log(`Found ${violations.length} violation type(s):\n`);
        printViolations(violations, { showHelpUrl: true });
        return;
      }

      if (!dir) {
        console.error('Provide a directory to scan, or use --pdf <file>.');
        process.exitCode = 1;
        return;
      }
      const rootDir = path.resolve(dir);
      // --static forces the offline JSX path even when a --url is given.
      const url = opts.static ? undefined : opts.url;

      if (url) {
        console.log(`Scanning ${url} with axe-core...`);
      } else if (opts.html) {
        console.log(`Scanning ${rootDir} (static HTML)...`);
      } else {
        console.log(`Scanning ${rootDir} (static JSX)...`);
      }
      if (opts.markdown) {
        console.log(`Also scanning ${rootDir} (Markdown)...`);
      }
      if (opts.components) {
        console.log(`Also scanning ${rootDir} (Vue/Svelte/Astro/Handlebars/Blade/Angular)...`);
      }
      if (opts.sensory) {
        console.log(`Also scanning ${rootDir} (sensory-characteristics instructions)...`);
      }
      if (opts.descriptive) {
        console.log(`Also scanning ${rootDir} (vague headings/labels)...`);
      }
      if (opts.errors) {
        console.log(`Also scanning ${rootDir} (error messages without suggestions)...`);
      }
      if (opts.tables) {
        console.log(`Also scanning ${rootDir} (fake table captions)...`);
      }
      if (opts.shortcuts) {
        console.log(`Also scanning ${rootDir} (single-character key shortcuts)...`);
      }

      const base = await scanSource(rootDir, { url, html: opts.html });
      const violations = [
        ...base,
        ...(opts.markdown ? await scanMarkdown(rootDir) : []),
        ...(opts.components ? await scanComponents(rootDir) : []),
        ...(opts.sensory ? await scanSensoryInstructions(rootDir) : []),
        ...(opts.descriptive ? await scanVagueHeadings(rootDir) : []),
        ...(opts.errors ? await scanErrorSuggestions(rootDir) : []),
        ...(opts.tables ? await scanFakeTableCaptions(rootDir) : []),
        ...(opts.shortcuts ? await scanCharacterKeyShortcuts(rootDir) : []),
      ];

      if (violations.length === 0) {
        console.log('No accessibility violations found.');
        return;
      }

      console.log(`Found ${violations.length} violation type(s):\n`);
      printViolations(violations, { showHelpUrl: true });
    });
}
