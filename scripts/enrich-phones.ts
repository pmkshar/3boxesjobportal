/**
 * Enrich missing phone numbers via web search
 * Targets companies in live-data-dataset.json that lack phone numbers
 */
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const DATASET_PATH = path.join(__dirname, 'live-data-dataset.json');
const WEB_SEARCH_CMD = 'npx z-ai-web-dev-sdk function --name "web_search"';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

interface SearchResult { url: string; name: string; snippet: string; }

async function webSearch(query: string, num = 3): Promise<SearchResult[]> {
  try {
    const tmpFile = `/tmp/ws-enrich-${Date.now()}.json`;
    execSync(`${WEB_SEARCH_CMD} --args '{"query": ${JSON.stringify(query)}, "num": ${num}}' -o ${tmpFile}`, { stdio: 'pipe', timeout: 20000 });
    const results = JSON.parse(fs.readFileSync(tmpFile, 'utf-8'));
    try { fs.unlinkSync(tmpFile); } catch {}
    return Array.isArray(results) ? results : [];
  } catch { return []; }
}

function extractPhone(snippets: string[]): string {
  const patterns = [
    /\+91[-\s]?\d{2,4}[-\s]?\d{3,4}[-\s]?\d{4}/g,
    /1800[-\s]?\d{3,4}[-\s]?\d{3,4}/g,
    /0\d{2,4}[-\s]?\d{3,4}[-\s]?\d{3,4}/g,
  ];
  for (const snippet of snippets) {
    for (const pattern of patterns) {
      const matches = snippet.match(pattern);
      if (matches?.length && matches[0].replace(/[-\s]/g, '').length >= 10) return matches[0].trim();
    }
  }
  return '';
}

function extractEmail(snippets: string[]): string {
  const emailRegex = /[a-zA-Z0-9._%+-]+@(?:careers|hr|recruitment|jobs|talent)[a-zA-Z0-9.-]*\.[a-zA-Z]{2,}/gi;
  for (const snippet of snippets) {
    const m = snippet.match(emailRegex);
    if (m?.length) return m[0];
  }
  return '';
}

async function main() {
  const dataset = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf-8'));
  const companiesNeedingPhone = dataset.companies.filter((c: any) => !c.contactPhone || c.contactPhone === '');
  
  console.log(`\n🔍 Enriching ${companiesNeedingPhone.length} companies with phone numbers via web search...\n`);
  
  let enriched = 0;
  // Process in batches of 5
  for (let i = 0; i < companiesNeedingPhone.length; i += 5) {
    const batch = companiesNeedingPhone.slice(i, i + 5);
    const promises = batch.map(async (company: any) => {
      const results = await webSearch(`${company.name} contact phone number India office`, 3);
      await sleep(300);
      
      const snippets = results.map((r: any) => r.snippet);
      const phone = extractPhone(snippets);
      const email = extractEmail(snippets);
      
      if (phone) {
        company.contactPhone = phone;
        enriched++;
        console.log(`  ✅ ${company.name}: ${phone}`);
      }
      if (email && !company.contactEmail.includes('careers@')) {
        company.contactEmail = email;
      }
    });
    
    await Promise.all(promises);
    if (i + 5 < companiesNeedingPhone.length) await sleep(500);
  }
  
  // Save updated dataset
  fs.writeFileSync(DATASET_PATH, JSON.stringify(dataset, null, 2), 'utf-8');
  
  const totalWithPhone = dataset.companies.filter((c: any) => c.contactPhone && c.contactPhone !== '').length;
  console.log(`\n  📊 Enrichment complete:`);
  console.log(`     Phones found: ${enriched}`);
  console.log(`     Total with phones: ${totalWithPhone}/${dataset.companies.length}`);
  console.log(`     Dataset updated: ${DATASET_PATH}\n`);
}

main().catch(console.error);
