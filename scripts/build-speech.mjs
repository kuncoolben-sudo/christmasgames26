/**
 * Pre-generates the natural voice of the vocabulary: one MP3 per English word or sentence the display reads aloud (the four answer
 * words of every emoji question, and the question and four answers of every boss question, of both games), made with Azure Speech.
 *
 *   AZURE_SPEECH_KEY=... AZURE_SPEECH_REGION=southeastasia npm run speech:build
 *   npm run speech:build -- --dry        list the words and the character count, no key needed
 *   npm run speech:build -- --voices     list the en-GB / en-US voices your key can use
 *
 * Output (committed, served as static files):
 *   apps/web/public/speech/<hash>.mp3
 *   apps/web/public/speech/manifest.json     { "normalized word": "<hash>.mp3" }
 *
 * Files that already exist are reused, so re-running only pays for new or changed words (about 50 words per game, well
 * under 1,000 characters: far inside Azure's free monthly allowance). When `ffmpeg` is installed every file is also brought to the same
 * loudness (-12 LUFS, louder than usual speech so it carries in a classroom), so the voice is not quieter than the game's own sounds; without it the raw Azure files are kept.
 * The page plays these files first and falls back to the browser's voice for any word without one
 * (`apps/web/src/features/audio/recorded-speech.ts`).
 *
 * The key is read from the environment only; it is never written anywhere.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(repoRoot, 'apps', 'web', 'public', 'speech');
/**
 * The two activities in English, of both games (game 1 in content/questions, game 2 in content/new-year/questions): what
 * the display reads aloud is the question (boss only) and the four answers.
 */
const questionFiles = [
  ['content', 'questions'],
  ['content', 'new-year', 'questions'],
].flatMap((folder) =>
  ['emoji-challenge.json', 'boss-battle.json'].map((name) => join(repoRoot, ...folder, name)),
);
const args = new Set(process.argv.slice(2));

const KEY = process.env.AZURE_SPEECH_KEY;
const REGION = process.env.AZURE_SPEECH_REGION || 'southeastasia';
const VOICE = process.env.AZURE_VOICE || 'en-GB-MaisieNeural'; // a British child's voice
const RATE = process.env.AZURE_RATE || '-25%'; // slow and clear, for learners
const PITCH = process.env.AZURE_PITCH || '0%';
const LOUDNESS = 'loudnorm=I=-12:TP=-1.0:LRA=7';
const ENDPOINT =
  process.env.AZURE_TTS_ENDPOINT ||
  `https://${REGION}.tts.speech.microsoft.com/cognitiveservices/v1`;
const VOICES_URL =
  process.env.AZURE_VOICES_ENDPOINT ||
  `https://${REGION}.tts.speech.microsoft.com/cognitiveservices/voices/list`;

/** Must match `normalizeSpeechText()` in apps/web/src/features/audio/recorded-speech.ts. */
const normalize = (text) => text.trim().toLowerCase().replace(/\s+/g, ' ');

function hasFfmpeg() {
  return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
}
const NORMALIZE_LOUDNESS = hasFfmpeg();

function collectWords() {
  const words = new Map();
  const add = (text) => {
    if (typeof text === 'string' && text.trim() !== '') words.set(normalize(text), text.trim());
  };
  for (const file of questionFiles) {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    for (const question of data.questions) {
      add(question.prompt.text); // the boss question; the emoji challenge has an emoji instead
      for (const option of question.options) add(option.text);
    }
  }
  return words;
}

const escapeXml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ssml = (text) =>
  `<speak version="1.0" xml:lang="en-GB" xmlns="http://www.w3.org/2001/10/synthesis">` +
  `<voice name="${VOICE}"><prosody rate="${RATE}" pitch="${PITCH}">${escapeXml(text)}</prosody></voice></speak>`;
const fileFor = (normalized) =>
  createHash('sha1')
    .update(`${VOICE}|${RATE}|${PITCH}|${NORMALIZE_LOUDNESS ? LOUDNESS : 'raw'}|${normalized}`)
    .digest('hex')
    .slice(0, 14) + '.mp3';

async function listVoices() {
  const response = await fetch(VOICES_URL, { headers: { 'Ocp-Apim-Subscription-Key': KEY } });
  if (!response.ok)
    throw new Error(`voices list failed: ${response.status} ${await response.text()}`);
  return (await response.json()).filter((voice) => voice.Locale.startsWith('en-'));
}

async function synthesize(text) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': KEY,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
        'User-Agent': 'reindeer-race-speech-build',
      },
      body: ssml(text),
    });
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    if (response.status === 429 || response.status >= 500) {
      await new Promise((resolveWait) => setTimeout(resolveWait, 1500 * attempt));
      continue;
    }
    throw new Error(
      `Azure Speech answered ${response.status} for "${text}": ${await response.text()}`,
    );
  }
  throw new Error(`Azure Speech kept failing for "${text}"`);
}

/** Brings one file to the common loudness; keeps the raw bytes if ffmpeg refuses. */
function loudnessNormalized(bytes, scratch) {
  const input = join(scratch, 'in.mp3');
  const output = join(scratch, 'out.mp3');
  writeFileSync(input, bytes);
  const result = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-i',
      input,
      '-af',
      LOUDNESS,
      '-ar',
      '24000',
      '-ac',
      '1',
      '-b:a',
      '64k',
      output,
    ],
    { stdio: 'inherit' },
  );
  if (result.status !== 0 || !existsSync(output)) {
    console.warn('  ffmpeg could not process a file; keeping the raw one');
    return bytes;
  }
  return readFileSync(output);
}

const words = collectWords();
const characters = [...words.values()].reduce((sum, text) => sum + text.length, 0);
console.log(
  `${words.size} words, ${characters} characters (voice ${VOICE}, rate ${RATE}, region ${REGION}, ` +
    `${NORMALIZE_LOUDNESS ? 'loudness-normalized with ffmpeg' : 'ffmpeg not found: raw files'})`,
);

if (args.has('--dry')) {
  for (const text of words.values()) console.log(' -', text);
  process.exit(0);
}
if (!KEY) {
  console.error(
    'Missing AZURE_SPEECH_KEY. Create a free Speech resource in Azure (docs/DEPLOYMENT.md §11) and put its key in the environment.',
  );
  process.exit(1);
}
if (args.has('--voices')) {
  for (const voice of await listVoices()) {
    console.log(`${voice.ShortName}\t${voice.Gender}\t${voice.VoiceType ?? ''}`);
  }
  process.exit(0);
}

const voices = await listVoices().catch((error) => {
  console.warn('could not verify the voice:', error.message);
  return null;
});
if (voices && !voices.some((voice) => voice.ShortName === VOICE)) {
  console.error(
    `Voice ${VOICE} is not available. English voices: ${voices.map((voice) => voice.ShortName).join(', ')}\nSet AZURE_VOICE to one of them.`,
  );
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), 'speech-'));
const manifest = {};
let made = 0;
try {
  for (const [normalized, text] of words) {
    const file = fileFor(normalized);
    manifest[normalized] = file;
    if (existsSync(join(outDir, file))) continue;
    let bytes = await synthesize(text);
    if (NORMALIZE_LOUDNESS) bytes = loudnessNormalized(bytes, scratch);
    writeFileSync(join(outDir, file), bytes);
    made += 1;
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
// Files no longer in the manifest (an older voice, speed or loudness) are removed, so the folder holds only what is used.
const used = new Set(Object.values(manifest));
let removed = 0;
for (const name of readdirSync(outDir)) {
  if (name.endsWith('.mp3') && !used.has(name)) {
    rmSync(join(outDir, name));
    removed += 1;
  }
}
if (removed > 0) console.log(`removed ${removed} stale files`);
console.log(`done: ${made} new files, ${words.size - made} reused → apps/web/public/speech/`);
