/**
 * AI Provider Abstraction Layer
 *
 * Supports: OpenAI (GPT-4o, GPT-4o-mini), Anthropic (Claude 3.5 Sonnet), Google (Gemini Pro)
 * Configurable via env vars: OPENAI_API_KEY, ANTHROPIC_API_KEY, GOOGLE_AI_API_KEY
 * Default provider: set via AI_DEFAULT_PROVIDER env var (falls back to openai)
 */

import OpenAI from 'openai'
import Anthropic from '@anthropic-ai/sdk'
import { GoogleGenerativeAI } from '@google/generative-ai'

// ─── Types ──────────────────────────────────────────────────────────

export type AIProvider = 'openai' | 'anthropic' | 'google'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ChatCompletionOptions {
  model?: string
  temperature?: number
  maxTokens?: number
  responseFormat?: 'json_object' | 'text'
  provider?: AIProvider
}

export interface ChatCompletionResult {
  content: string
  provider: AIProvider
  model: string
  usage?: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
}

export interface EmbeddingResult {
  embedding: number[]
  provider: AIProvider
  model: string
}

export interface AIProviderConfig {
  apiKey: string
  defaultModel: string
  embeddingModel: string
}

// ─── Provider Configs ──────────────────────────────────────────────

function getProviderConfig(provider: AIProvider): AIProviderConfig {
  switch (provider) {
    case 'openai':
      return {
        apiKey: process.env.OPENAI_API_KEY || '',
        defaultModel: 'gpt-4o',
        embeddingModel: 'text-embedding-3-small',
      }
    case 'anthropic':
      return {
        apiKey: process.env.ANTHROPIC_API_KEY || '',
        defaultModel: 'claude-3-5-sonnet-20241022',
        embeddingModel: '', // Anthropic doesn't provide embeddings
      }
    case 'google':
      return {
        apiKey: process.env.GOOGLE_AI_API_KEY || '',
        defaultModel: 'gemini-1.5-pro',
        embeddingModel: 'embedding-001',
      }
  }
}

function isProviderAvailable(provider: AIProvider): boolean {
  const config = getProviderConfig(provider)
  return !!config.apiKey
}

// ─── Provider Priority ─────────────────────────────────────────────

const DEFAULT_PROVIDER = (process.env.AI_DEFAULT_PROVIDER as AIProvider) || 'openai'

const PROVIDER_FALLBACK_ORDER: AIProvider[] = ['openai', 'anthropic', 'google']

function getProviderOrder(preferred?: AIProvider): AIProvider[] {
  const available = PROVIDER_FALLBACK_ORDER.filter(isProviderAvailable)
  if (!available.length) return [] // No providers configured

  if (preferred && isProviderAvailable(preferred)) {
    // Put preferred first, then the rest in priority order
    const rest = available.filter((p) => p !== preferred)
    return [preferred, ...rest]
  }

  // Use default first if available, otherwise first available
  if (isProviderAvailable(DEFAULT_PROVIDER)) {
    const rest = available.filter((p) => p !== DEFAULT_PROVIDER)
    return [DEFAULT_PROVIDER, ...rest]
  }

  return available
}

// ─── Chat Completion Implementations ───────────────────────────────

async function openaiChatCompletion(
  messages: ChatMessage[],
  options: ChatCompletionOptions
): Promise<ChatCompletionResult> {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  const model = options.model || 'gpt-4o'

  const response = await client.chat.completions.create({
    model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 2048,
    ...(options.responseFormat === 'json_object' ? { response_format: { type: 'json_object' } } : {}),
  })

  return {
    content: response.choices[0]?.message?.content || '',
    provider: 'openai',
    model,
    usage: response.usage
      ? {
          promptTokens: response.usage.prompt_tokens,
          completionTokens: response.usage.completion_tokens,
          totalTokens: response.usage.total_tokens,
        }
      : undefined,
  }
}

async function anthropicChatCompletion(
  messages: ChatMessage[],
  options: ChatCompletionOptions
): Promise<ChatCompletionResult> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  const model = options.model || 'claude-3-5-sonnet-20241022'

  // Extract system message for Anthropic (requires separate system param)
  const systemMessage = messages.find((m) => m.role === 'system')?.content || ''
  const nonSystemMessages = messages.filter((m) => m.role !== 'system')

  const response = await client.messages.create({
    model,
    max_tokens: options.maxTokens ?? 2048,
    system: systemMessage || undefined,
    messages: nonSystemMessages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
  })

  const textBlock = response.content.find((b) => b.type === 'text')
  return {
    content: textBlock?.type === 'text' ? textBlock.text : '',
    provider: 'anthropic',
    model,
    usage: {
      promptTokens: response.usage.input_tokens,
      completionTokens: response.usage.output_tokens,
      totalTokens: response.usage.input_tokens + response.usage.output_tokens,
    },
  }
}

async function googleChatCompletion(
  messages: ChatMessage[],
  options: ChatCompletionOptions
): Promise<ChatCompletionResult> {
  const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY!)
  const model = options.model || 'gemini-1.5-pro'

  const geminiModel = genAI.getGenerativeModel({
    model,
    generationConfig: {
      temperature: options.temperature ?? 0.7,
      maxOutputTokens: options.maxTokens ?? 2048,
    },
  })

  // Convert messages to Gemini format
  const systemInstruction = messages.find((m) => m.role === 'system')?.content
  const conversationMessages = messages.filter((m) => m.role !== 'system')

  // Build history (all but last user message)
  const history = conversationMessages.slice(0, -1).map((m) => ({
    role: m.role === 'assistant' ? 'model' as const : 'user' as const,
    parts: [{ text: m.content }],
  }))

  const lastMessage = conversationMessages[conversationMessages.length - 1]?.content || ''

  const chat = geminiModel.startChat({
    history,
    ...(systemInstruction ? { systemInstruction } : {}),
  })

  const result = await chat.sendMessage(lastMessage)
  const response = result.response

  return {
    content: response.text(),
    provider: 'google',
    model,
    usage: {
      promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
      completionTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      totalTokens: response.usageMetadata?.totalTokenCount ?? 0,
    },
  }
}

// ─── Embedding Implementations ─────────────────────────────────────

async function openaiGenerateEmbedding(text: string): Promise<EmbeddingResult> {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  const response = await client.embeddings.create({
    model: 'text-embedding-3-small',
    input: text,
  })
  return {
    embedding: response.data[0].embedding,
    provider: 'openai',
    model: 'text-embedding-3-small',
  }
}

async function googleGenerateEmbedding(text: string): Promise<EmbeddingResult> {
  const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY!)
  const model = genAI.getGenerativeModel({ model: 'embedding-001' })
  const result = await model.embedContent(text)
  return {
    embedding: result.embedding.values,
    provider: 'google',
    model: 'embedding-001',
  }
}

// ─── Streaming ─────────────────────────────────────────────────────

/** Small, fast chat models for conversational features that show the answer while it is written. */
const FAST_CHAT_MODELS: Record<AIProvider, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-20241022',
  google: 'gemini-1.5-flash',
}

/**
 * streamChatCompletion — yields the answer as it is produced.
 *
 * OpenAI streams token by token. The Anthropic and Google SDKs are called without streaming
 * here and their finished answer is yielded as one piece. Providers are tried in the same
 * order as chatCompletion, except that a provider which already produced text is not replaced
 * mid-answer. Throws when no provider could answer.
 */
export async function* streamChatCompletion(
  messages: ChatMessage[],
  options: ChatCompletionOptions & { timeoutMs?: number } = {}
): AsyncGenerator<string, void, void> {
  const providerOrder = getProviderOrder(options.provider)

  if (!providerOrder.length) {
    throw new Error(
      'No AI provider configured. Set at least one of: OPENAI_API_KEY, ANTHROPIC_API_KEY, GOOGLE_AI_API_KEY'
    )
  }

  const errors: { provider: AIProvider; error: unknown }[] = []
  const timeoutMs = options.timeoutMs ?? 25000

  for (const provider of providerOrder) {
    let produced = false
    try {
      const model = options.model || FAST_CHAT_MODELS[provider]

      if (provider === 'openai') {
        const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
        const stream = await client.chat.completions.create(
          {
            model,
            messages: messages.map((m) => ({ role: m.role, content: m.content })),
            temperature: options.temperature ?? 0.5,
            max_tokens: options.maxTokens ?? 500,
            stream: true,
          },
          { timeout: timeoutMs }
        )
        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content || ''
          if (delta) {
            produced = true
            yield delta
          }
        }
        return
      }

      const result = provider === 'anthropic'
        ? await anthropicChatCompletion(messages, { ...options, model })
        : await googleChatCompletion(messages, { ...options, model })
      if (result.content) {
        produced = true
        yield result.content
      }
      return
    } catch (err) {
      console.error(`AI provider ${provider} failed (stream):`, err)
      errors.push({ provider, error: err })
      // Half an answer from one model cannot be continued by another — stop here.
      if (produced) break
    }
  }

  const errorMessages = errors
    .map((e) => `${e.provider}: ${e.error instanceof Error ? e.error.message : 'Unknown error'}`)
    .join('; ')
  throw new Error(`All AI providers failed. Errors: ${errorMessages}`)
}

// ─── Public API ────────────────────────────────────────────────────

/**
 * chatCompletion — Send messages to an AI provider with automatic fallback.
 * If the preferred provider fails, it tries the next available provider.
 */
export async function chatCompletion(
  messages: ChatMessage[],
  options: ChatCompletionOptions = {}
): Promise<ChatCompletionResult> {
  const providerOrder = getProviderOrder(options.provider)

  if (!providerOrder.length) {
    throw new Error(
      'No AI provider configured. Set at least one of: OPENAI_API_KEY, ANTHROPIC_API_KEY, GOOGLE_AI_API_KEY'
    )
  }

  const errors: { provider: AIProvider; error: unknown }[] = []

  for (const provider of providerOrder) {
    try {
      switch (provider) {
        case 'openai':
          return await openaiChatCompletion(messages, options)
        case 'anthropic':
          return await anthropicChatCompletion(messages, options)
        case 'google':
          return await googleChatCompletion(messages, options)
      }
    } catch (err) {
      console.error(`AI provider ${provider} failed:`, err)
      errors.push({ provider, error: err })
    }
  }

  // All providers failed
  const errorMessages = errors
    .map((e) => `${e.provider}: ${e.error instanceof Error ? e.error.message : 'Unknown error'}`)
    .join('; ')
  throw new Error(`All AI providers failed. Errors: ${errorMessages}`)
}

/**
 * generateEmbedding — Generate an embedding vector for the given text.
 * Uses OpenAI first, then Google. Anthropic doesn't support embeddings.
 */
export async function generateEmbedding(text: string): Promise<EmbeddingResult> {
  // Prefer OpenAI for embeddings (most reliable), then Google
  if (isProviderAvailable('openai')) {
    try {
      return await openaiGenerateEmbedding(text)
    } catch (err) {
      console.error('OpenAI embedding failed, falling back:', err)
    }
  }

  if (isProviderAvailable('google')) {
    try {
      return await googleGenerateEmbedding(text)
    } catch (err) {
      console.error('Google embedding failed:', err)
    }
  }

  throw new Error('No embedding provider available. Set OPENAI_API_KEY or GOOGLE_AI_API_KEY')
}

/**
 * getAvailableProviders — Returns list of configured AI providers
 */
export function getAvailableProviders(): AIProvider[] {
  return PROVIDER_FALLBACK_ORDER.filter(isProviderAvailable)
}

/**
 * getDefaultProvider — Returns the default provider name
 */
export function getDefaultProvider(): AIProvider {
  return DEFAULT_PROVIDER
}
