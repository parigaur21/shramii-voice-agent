// RAG: answers customer questions from data/faq.md only.
// Retrieve the closest FAQ sections, then answer from them. If the answer is not there, say so.
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { Document } from '@langchain/core/documents';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { RunnableLambda } from '@langchain/core/runnables';
import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { config } from './config.js';

// One FAQ section = one chunk.
const documents = readFileSync(new URL('../data/faq.md', import.meta.url), 'utf8')
  .split(/^## /m).map((s) => s.trim()).filter(Boolean)
  .map((section) => new Document({ pageContent: section, metadata: { title: section.split(/\r?\n/)[0] } }));

const NOT_FOUND = { answered: false, answer: '', source: '' };

// The final repair price depends on the inspection. A wrong price is worse than no price,
// so this question always goes to a person.
const REPAIR_PRICE = /(repair|fix|theek|total|मरम्मत|ठीक).*(cost|price|charge|kitna|paisa|कितना|खर्च)|(cost|price|kitna|kharcha|कितना|खर्च).*(repair|fix|theek|मरम्मत|ठीक)/i;

const AnswerSchema = z.object({
  answered: z.boolean().describe('True only if the FAQ text contains the answer.'),
  answer: z.string().describe('One or two short sentences in the language of the question. Empty if not answered.'),
  source: z.string().describe('Title of the FAQ section used. Empty if not answered.'),
});

const prompt = ChatPromptTemplate.fromMessages([
  ['system', 'Answer only from this FAQ. If the answer is not in it, set answered to false. Never guess a price.\n\n{context}'],
  ['human', '{question}'],
]);

const cosine = (a, b) => {
  let dot = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; }
  return dot / (Math.sqrt(x) * Math.sqrt(y));
};

const words = (text) => new Set(text.toLowerCase().match(/[a-z]{3,}/g) || []);
const COMMON = new Set(['how', 'much', 'what', 'the', 'you', 'your', 'are', 'can', 'will', 'for', 'and', 'does', 'with', 'there', 'have', 'after']);

export function buildFaq({ online = config.online, model = config.geminiModel } = {}) {
  if (!online) return RunnableLambda.from(answerByKeywords).withConfig({ runName: 'faq_rag_offline' });

  const embeddings = new GoogleGenerativeAIEmbeddings({ model: config.embeddingModel });
  const answerer = prompt.pipe(new ChatGoogleGenerativeAI({ model, temperature: 0, maxRetries: 2 })
    .withStructuredOutput(AnswerSchema, { name: 'faq_answer' }));
  let vectors; // FAQ vectors, made once

  return RunnableLambda.from(async (question, runConfig) => {
    if (REPAIR_PRICE.test(question)) return NOT_FOUND;
    vectors ??= await embeddings.embedDocuments(documents.map((d) => d.pageContent));
    const q = await embeddings.embedQuery(question);
    const top = documents.map((doc, i) => ({ doc, score: cosine(q, vectors[i]) })).sort((a, b) => b.score - a.score).slice(0, 3);
    return answerer.invoke({ question, context: top.map((t) => t.doc.pageContent).join('\n\n') }, runConfig);
  }).withConfig({ runName: 'faq_rag' });
}

// Offline: pick the section sharing the most words with the question (two or more).
function answerByKeywords(question) {
  if (REPAIR_PRICE.test(question)) return NOT_FOUND;
  const asked = [...words(question)].filter((w) => !COMMON.has(w));
  const best = documents
    .map((doc) => ({ doc, score: asked.filter((w) => words(doc.pageContent).has(w)).length }))
    .sort((a, b) => b.score - a.score)[0];
  if (best.score < 2) return NOT_FOUND;
  return { answered: true, answer: best.doc.pageContent.split(/\r?\n/).slice(1).join(' ').trim(), source: best.doc.metadata.title };
}
