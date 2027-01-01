const PT_BR = {
  "Question": "Pergunta",
  "the chat did not answer": "o chat não respondeu",
  "the computer was not listening in time": "o computador não estava ouvindo a tempo",
  "A message sealed with a key this device does not have.": "Mensagem fechada com uma chave que este aparelho não tem.",
  "The message did not reach the chat: {why}.": "A mensagem não chegou ao chat: {why}.",
  "**Page:** {title}. Open it on the computer.": "**Página:** {title}. Abra no computador para ver.",
  "untitled": "sem título",
  "The turn ended with an error: {why}": "O turno terminou com erro: {why}",
  "The chat did not take it: {why}": "O chat não recebeu: {why}",
  "no answer": "sem resposta",
  "The chat called: {text}": "O chat chamou: {text}",
  "Stopped.": "Parado.",
  "Untitled chat": "Chat sem título",
  "Account default": "Padrão da conta",
  "Effort": "Esforço",
  "Computer": "Computador",
  "Cloud": "Nuvem",
  "The Hive does not do this from the phone yet.": "O Hive ainda não faz isso pelo celular.",
  "This question is no longer open.": "Esta pergunta não está mais aberta.",
  "Pick or write an answer.": "Escolha ou escreva uma resposta.",
  "To change the agent, open a new chat.": "Para trocar de agente, abra um chat novo.",
  "The chat refused the change: {why}": "O chat recusou a troca: {why}",
  "The chat did not answer in time. See if the computer is on.": "O chat não respondeu a tempo. Veja se o computador está ligado.",
  "Your computer is not listening right now. Open the Hive on it first.": "Seu computador não está ouvindo agora. Abra o Hive nele primeiro.",
  "Write what the chat should do.": "Escreva o que o chat deve fazer.",
  "the computer did not answer in time": "o computador não respondeu a tempo",
  "Pictures of the message above.": "Imagens da mensagem acima.",
  "The pictures of the message above were lost on the way. Attach them again.": "As imagens da mensagem acima se perderam no caminho. Anexe de novo.",
  "The Hive only takes pictures from the phone.": "O Hive só recebe imagens pelo celular.",
  "That picture is too big for the Hive.": "Essa imagem é grande demais para o Hive.",
  "The picture did not reach the Hive. Take it off and attach it again.": "A imagem não chegou ao Hive. Tire e anexe de novo.",
  "This device cannot open the picture.": "Este aparelho não consegue abrir a imagem.",
  "This chat is no longer in the Hive.": "Este chat não está mais no Hive.",
  "The chat is still opening on the computer.": "O chat ainda está abrindo no computador."
};

export const fill = (text, given = {}) => text.replace(/\{(\w+)\}/g, (whole, name) => (name in given ? String(given[name]) : whole));

export const speaksPortuguese = (language) => /^\s*pt\b/i.test(String(language || ""));

export const phraseIn = (language) => {
  const table = speaksPortuguese(language) ? PT_BR : {};
  return (text, given) => fill(table[text] ?? text, given);
};

export const phrases = () => Object.keys(PT_BR);
