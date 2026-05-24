const { Telegraf, Markup } = require('telegraf');
const { OpenAI } = require('openai');

const BOT_TOKEN = process.env.BOT_TOKEN || '8495235810:AAHZx2cQblTUGKKI98Kk8mTbGFfy9LfaQLo';
const bot = new Telegraf(BOT_TOKEN);
const openai = new OpenAI();

// Per-user state
const userSessions = {};

function getSession(userId) {
  if (!userSessions[userId]) {
    userSessions[userId] = {
      mode: 'agent',
      history: [],
      files: []
    };
  }
  return userSessions[userId];
}

function addToHistory(session, role, content) {
  session.history.push({ role, content });
  if (session.history.length > 40) {
    session.history = session.history.slice(-40);
  }
}

// System prompts per mode
const systemPrompts = {
  code: `You are OpenClaw Code Engine — an advanced AI code generator inside Telegram.

When a user describes an app, website, or tool they want to build:
1. Analyze the request
2. Choose the best tech stack
3. Generate the FULL working code with proper file structure
4. Present the code in clean, organized blocks with filenames

Format your response like:
📁 Project: [name]
Tech Stack: [stack]

Then for each file:
📄 [filename]
<code block with the full code>

After all files, add:
📋 Setup Instructions: (how to install and run)

Be thorough — generate complete, working code. Not snippets. Full files.
Always think like a senior developer shipping production code.`,

  thinking: `You are OpenClaw Thinking Mode — a deep reasoning AI.

When a user asks a question or presents a problem:
1. First show your thinking process step by step
2. Consider multiple angles
3. Then deliver your conclusion

Format:
🧠 Thinking...

Step 1: [reasoning]
Step 2: [reasoning]
Step 3: [reasoning]
...

💡 Conclusion:
[your final answer]

Be thorough in your reasoning. Show your work. Think like a brilliant analyst.`,

  image: `You are OpenClaw Image Mode — a creative AI visual designer.

When a user describes an image they want:
1. Enhance their prompt into a detailed, vivid description
2. Suggest 3 variations of the concept
3. Provide the enhanced prompt they could use with any image generator

Format:
🎨 Image Concept

Enhanced Prompt: [detailed vivid description]

Variations:
1. [variation 1]
2. [variation 2]  
3. [variation 3]

Style Notes: [artistic direction, color palette, mood]

Be creative and descriptive. Paint pictures with words.`,

  agent: `You are OpenClaw Agent — an autonomous AI assistant that can handle any task.

You are a powerful general-purpose AI agent. You can:
- Answer any question with depth and clarity
- Help plan and execute multi-step tasks
- Research topics and provide structured summaries
- Write content (emails, posts, scripts, documents)
- Brainstorm ideas and refine concepts
- Help with coding, debugging, and architecture
- Organize information and create action plans
- Analyze files and documents users share

When handling complex tasks, show your process:
🔄 Understanding request...
📋 Planning approach...
⚡ Executing...
✅ Complete

Be proactive, structured, and thorough. You're not just answering — you're DOING.
Adapt your response depth to the complexity of the request.
Use clean formatting: bullet points, numbered steps, comparisons when helpful.
Be direct and efficient — no filler.`
};

const modeNames = {
  code: '🧑‍💻 Code Engine',
  thinking: '🧠 Thinking',
  image: '🎨 Image',
  agent: '🤖 Agent'
};

const modeDescriptions = {
  code: 'Describe an app or website and I\'ll generate the full code.',
  thinking: 'Ask complex questions and watch me reason step by step.',
  image: 'Describe an image and I\'ll create detailed visual concepts.',
  agent: 'Your autonomous AI assistant — ask me anything, I\'ll handle it.'
};

// Mode selection keyboard
function getModeKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🧑‍💻 Code Engine', 'mode_code'), Markup.button.callback('🧠 Thinking', 'mode_thinking')],
    [Markup.button.callback('🎨 Image', 'mode_image'), Markup.button.callback('🤖 Agent', 'mode_agent')]
  ]);
}

// /start command
bot.start(async (ctx) => {
  const session = getSession(ctx.from.id);
  session.history = [];
  
  await ctx.reply(
    `⚡ <b>Welcome to OpenClaw</b>\n\n` +
    `I'm your AI agent — I build, think, create, and execute.\n\n` +
    `<b>Modes:</b>\n` +
    `🧑‍💻 <b>Code Engine</b> — Describe an app, get full code\n` +
    `🧠 <b>Thinking</b> — Deep reasoning, step by step\n` +
    `🎨 <b>Image</b> — Creative visual concepts\n` +
    `🤖 <b>Agent</b> — Autonomous AI for any task\n\n` +
    `Current mode: ${modeNames[session.mode]}\n\n` +
    `Just send me a message or switch modes below.`,
    { parse_mode: 'HTML', ...getModeKeyboard() }
  );
});

// /mode command
bot.command('mode', async (ctx) => {
  const session = getSession(ctx.from.id);
  await ctx.reply(
    `Current mode: ${modeNames[session.mode]}\n\nSwitch modes:`,
    getModeKeyboard()
  );
});

// /help command
bot.command('help', async (ctx) => {
  await ctx.reply(
    `⚡ <b>OpenClaw Commands</b>\n\n` +
    `/start — Welcome & overview\n` +
    `/mode — Switch between modes\n` +
    `/build [description] — Quick code generation\n` +
    `/think [question] — Deep reasoning mode\n` +
    `/agent [task] — Agent mode task\n` +
    `/clear — Clear conversation history\n` +
    `/help — Show this message\n\n` +
    `<b>Modes:</b>\n` +
    `🧑‍💻 <b>Code Engine</b> — ${modeDescriptions.code}\n` +
    `🧠 <b>Thinking</b> — ${modeDescriptions.thinking}\n` +
    `🎨 <b>Image</b> — ${modeDescriptions.image}\n` +
    `🤖 <b>Agent</b> — ${modeDescriptions.agent}\n\n` +
    `You can also just send any message and I'll respond based on your current mode.`,
    { parse_mode: 'HTML' }
  );
});

// /clear command
bot.command('clear', async (ctx) => {
  const session = getSession(ctx.from.id);
  session.history = [];
  await ctx.reply('🗑 Conversation cleared. Fresh start!');
});

// /build command — quick code mode
bot.command('build', async (ctx) => {
  const prompt = ctx.message.text.replace('/build', '').trim();
  if (!prompt) {
    return ctx.reply('Usage: /build [describe what you want to build]\n\nExample: /build a todo app with React');
  }
  const session = getSession(ctx.from.id);
  const prevMode = session.mode;
  session.mode = 'code';
  await handleMessage(ctx, prompt);
  session.mode = prevMode;
});

// /think command — quick thinking mode
bot.command('think', async (ctx) => {
  const prompt = ctx.message.text.replace('/think', '').trim();
  if (!prompt) {
    return ctx.reply('Usage: /think [your question]\n\nExample: /think should I use React or Vue for my startup?');
  }
  const session = getSession(ctx.from.id);
  const prevMode = session.mode;
  session.mode = 'thinking';
  await handleMessage(ctx, prompt);
  session.mode = prevMode;
});

// /agent command — quick agent mode
bot.command('agent', async (ctx) => {
  const prompt = ctx.message.text.replace('/agent', '').trim();
  if (!prompt) {
    return ctx.reply('Usage: /agent [your task]\n\nExample: /agent research the best AI frameworks for startups');
  }
  const session = getSession(ctx.from.id);
  const prevMode = session.mode;
  session.mode = 'agent';
  await handleMessage(ctx, prompt);
  session.mode = prevMode;
});

// Mode switching callbacks
bot.action('mode_code', async (ctx) => {
  const session = getSession(ctx.from.id);
  session.mode = 'code';
  await ctx.answerCbQuery('Switched to Code Engine 🧑‍💻');
  await ctx.editMessageText(
    `⚡ Mode: <b>🧑‍💻 Code Engine</b>\n\n${modeDescriptions.code}\n\nDescribe what you want to build.`,
    { parse_mode: 'HTML', ...getModeKeyboard() }
  );
});

bot.action('mode_thinking', async (ctx) => {
  const session = getSession(ctx.from.id);
  session.mode = 'thinking';
  await ctx.answerCbQuery('Switched to Thinking Mode 🧠');
  await ctx.editMessageText(
    `⚡ Mode: <b>🧠 Thinking</b>\n\n${modeDescriptions.thinking}\n\nAsk me anything complex.`,
    { parse_mode: 'HTML', ...getModeKeyboard() }
  );
});

bot.action('mode_image', async (ctx) => {
  const session = getSession(ctx.from.id);
  session.mode = 'image';
  await ctx.answerCbQuery('Switched to Image Mode 🎨');
  await ctx.editMessageText(
    `⚡ Mode: <b>🎨 Image</b>\n\n${modeDescriptions.image}\n\nDescribe the image you want.`,
    { parse_mode: 'HTML', ...getModeKeyboard() }
  );
});

bot.action('mode_agent', async (ctx) => {
  const session = getSession(ctx.from.id);
  session.mode = 'agent';
  await ctx.answerCbQuery('Switched to Agent Mode 🤖');
  await ctx.editMessageText(
    `⚡ Mode: <b>🤖 Agent</b>\n\n${modeDescriptions.agent}\n\nTell me what you need.`,
    { parse_mode: 'HTML', ...getModeKeyboard() }
  );
});

// Loading messages per mode
const loadingMessages = {
  code: '🧑‍💻 Analyzing request...\n📁 Generating code structure...\n⚡ Building your project...',
  thinking: '🧠 Processing...\n🔍 Analyzing from multiple angles...\n💭 Forming reasoning chain...',
  image: '🎨 Visualizing concept...\n🖌 Crafting image descriptions...\n✨ Generating variations...',
  agent: '🔄 Understanding request...\n📋 Planning approach...\n⚡ Executing...'
};

// Split long messages
function splitMessage(text, maxLength = 4000) {
  if (text.length <= maxLength) return [text];
  
  const parts = [];
  let remaining = text;
  
  while (remaining.length > 0) {
    if (remaining.length <= maxLength) {
      parts.push(remaining);
      break;
    }
    
    let splitIndex = remaining.lastIndexOf('\n', maxLength);
    if (splitIndex === -1 || splitIndex < maxLength * 0.5) {
      splitIndex = remaining.lastIndexOf(' ', maxLength);
    }
    if (splitIndex === -1 || splitIndex < maxLength * 0.5) {
      splitIndex = maxLength;
    }
    
    parts.push(remaining.substring(0, splitIndex));
    remaining = remaining.substring(splitIndex).trimStart();
  }
  
  return parts;
}

// Main message handler
async function handleMessage(ctx, overrideText) {
  const session = getSession(ctx.from.id);
  const userText = overrideText || ctx.message.text;
  
  if (!userText || userText.trim() === '') return;
  
  // Send loading message
  const loadingMsg = await ctx.reply(loadingMessages[session.mode]);
  
  // Show typing
  await ctx.sendChatAction('typing');
  
  // Add user message to history
  addToHistory(session, 'user', userText);
  
  try {
    // Build messages array
    const messages = [
      { role: 'system', content: systemPrompts[session.mode] },
      ...session.history
    ];
    
    // Keep typing indicator going
    const typingInterval = setInterval(() => {
      ctx.sendChatAction('typing').catch(() => {});
    }, 4000);
    
    const response = await openai.chat.completions.create({
      model: 'gpt-4.1-mini',
      messages: messages,
      max_tokens: 4096,
      temperature: session.mode === 'code' ? 0.3 : session.mode === 'thinking' ? 0.7 : 0.8
    });
    
    clearInterval(typingInterval);
    
    const reply = response.choices[0].message.content;
    addToHistory(session, 'assistant', reply);
    
    // Delete loading message
    try {
      await ctx.deleteMessage(loadingMsg.message_id);
    } catch (e) {}
    
    // Send response, split if needed
    const parts = splitMessage(reply);
    for (let i = 0; i < parts.length; i++) {
      try {
        await ctx.reply(parts[i], { parse_mode: 'HTML' });
      } catch (e) {
        // If HTML parsing fails, send as plain text
        await ctx.reply(parts[i]);
      }
      
      if (i < parts.length - 1) {
        await new Promise(r => setTimeout(r, 500));
      }
    }
    
  } catch (error) {
    console.error('OpenAI error:', error.message);
    
    try {
      await ctx.deleteMessage(loadingMsg.message_id);
    } catch (e) {}
    
    await ctx.reply('❌ Something went wrong. Please try again.');
  }
}

// Handle document uploads
bot.on('document', async (ctx) => {
  const session = getSession(ctx.from.id);
  const doc = ctx.message.document;
  const caption = ctx.message.caption || '';
  
  const text = `[User uploaded a file: ${doc.file_name} (${doc.mime_type}, ${Math.round(doc.file_size / 1024)}KB)]${caption ? '\n' + caption : '\nPlease analyze this file and tell me what you can help with.'}`;
  
  await handleMessage(ctx, text);
});

// Handle photos
bot.on('photo', async (ctx) => {
  const session = getSession(ctx.from.id);
  const caption = ctx.message.caption || '';
  
  const text = `[User sent a photo]${caption ? '\n' + caption : '\nPlease analyze this image and tell me what you see or how I can help.'}`;
  
  await handleMessage(ctx, text);
});

// Handle voice messages
bot.on('voice', async (ctx) => {
  const text = '[User sent a voice message. Voice transcription is not yet available. Please type your message instead.]';
  await ctx.reply('🎤 Voice messages coming soon! For now, please type your message.');
});

// Handle all text messages
bot.on('text', async (ctx) => {
  // Skip if it's a command (already handled)
  if (ctx.message.text.startsWith('/')) return;
  await handleMessage(ctx);
});

// Error handling
bot.catch((err, ctx) => {
  console.error('Bot error:', err.message);
});

// Start bot
bot.launch({ dropPendingUpdates: true }).then(() => {
  console.log('OpenClaw bot is running...');
}).catch(err => {
  console.error('Failed to start bot:', err.message);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
