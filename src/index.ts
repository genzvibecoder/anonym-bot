import AnonymousChatBot from './bot';

async function main() {
  const bot = new AnonymousChatBot();
  await bot.start();
}

main().catch(console.error);