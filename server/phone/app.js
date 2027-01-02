import { linkApp, openHere, ringForTrial, trialCall, TRIAL_CALL_EVENT } from "/phone/app-link.mjs";
import { OLD_FOR_FILES, cutName, filesOf, leftFilesBehind, papersOf, plainNameOf, sentKeyOf, splitAttached } from "/phone/attached.mjs";
import { filesOnTheWay, receiveShared } from "/phone/shared.mjs";
import { createRecents, recentChats } from "/phone/recents.mjs";
import { SETTLES_MS, createHeights, createKeyboard, createPlace, fieldAt, isField } from "/phone/keyboard.mjs";
import { catalogIn, modelRow, modelsFrom } from "/phone/models.mjs";
import { createOffers } from "/phone/offers.mjs";
import { fromStdB64, toB64 } from "/phone/crypto.mjs";
import { Device } from "/phone/device.mjs";
import { avatarFor, avatarSvg, parseAvatar } from "/phone/avatar.mjs";
import { choicesOf, createDeck, splitAsk, withoutAdvice } from "/phone/deck.mjs";
import { canListen, createDictation } from "/phone/dictation.mjs";
import { DRESS_VARS, cleanDress, dressVars, slotOf } from "/phone/dress.mjs";
import { TEXT_PREVIEW_BYTES, decodePreviewText, filePreviewKind, previewTable, withoutFrontMatter } from "/phone/file-preview.mjs";
import { HEAD_ONLY, createFiles, fileAsked, fileNameOf, labelsOnly, lineStart, pathBeside } from "/phone/files.mjs";
import { renderMarkdown } from "/phone/markdown.mjs";
import { callFace, spokenFor } from "/phone/calls.mjs";
import { pdfInto } from "/phone/pdf-pages.mjs";
import { createPictures } from "/phone/pictures.mjs";
import { createFilms, posterOf } from "/phone/films.mjs";
import { createRenewal } from "/phone/renew.mjs";
import { ARCHIVED, byPlace, placeOf, roomOf, screenTold } from "/phone/rooms.mjs";
import { asksOf, groupsOf, itemsOf, kindOf, lineOf, linkOf, marksFor, nameOf } from "/phone/board.mjs";
import { whereTheWordsGo } from "/phone/stt-sound.mjs";
import { answersOf, countSteps, kindOfTool, plainTool, saidAt, threadNodes } from "/phone/turns.mjs";
import { LIMIT_SETTLES_MS, isLate, isLimitNote, isSpent, limitFace, limitLine, limitOf, limitShare, whenBack } from "/phone/limits.mjs";
import { birthTrouble, leftOut, lostNetwork, stoppedWhy } from "/phone/trouble.mjs";
import { createUnsent, withUnsent } from "/phone/unsent.mjs";
import { BEING_BORN, BORN_KEY, MAC_FRESH_MS, keyOfTheFirstWords, titleOfMission, withBorn } from "/phone/birth.mjs";
import { isWakeUp, talkNodes } from "/phone/talk.mjs";
import { readSlackNote, slackWords } from "/phone/slack-note.mjs";
import { createVoicing } from "/phone/voicing.mjs";
import { isTap, systemSwipesBack } from "/phone/swipe.mjs";
import { whenHeld } from "/phone/hold.mjs";
import { createLift } from "/phone/lift.mjs";
import { createCarry } from "/phone/carry.mjs";
import { createOrders, ordersFor } from "/phone/orders.mjs";
import { plainOf, quoteOf, splitQuote, tongueOf, withQuote } from "/phone/quote.mjs";
import { createMorph } from "/phone/morph.mjs";
import { BACK_FOR_MS, alreadyArrived, createNet, stuckWithoutComputer } from "/phone/offline.mjs";
import { OPEN_SEAL, SEEK_DOT, createOfflineStage } from "/phone/offline-stage.mjs";
import { PAGE_HEIGHT_MESSAGE, PAGE_HOST, PAGE_PING_MESSAGE, PAGE_POLICY, PAGE_READY_MESSAGE, PAGE_SHOWN_MESSAGE, PAGE_SOURCE_MESSAGE, dressPage, fitHeightOf, pageHeightOf, pageTitleOf } from "/phone/pages.mjs";

const DB = "hive-phone";
const HOST = `${location.origin}/sync`;
const $ = (id) => document.getElementById(id);
const drawn = (body, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const IC_NEXT = drawn('<path d="M9.5 6l6 6-6 6"/>', 16);
const IC_CHECK = drawn('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 16);
const IC_COPY = drawn('<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5"/>', 17);
const IC_PICTURE = drawn('<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4.5 16l4.5-4.5 4 4 2.5-2.5 4 4"/><circle cx="15" cy="9.5" r="1.2"/>', 20);
const IC_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.6-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z"/></svg>';
const IC_PAPER = drawn('<path d="M13.5 4H8a2.5 2.5 0 0 0-2.5 2.5v11A2.5 2.5 0 0 0 8 20h8a2.5 2.5 0 0 0 2.5-2.5V9Z"/><path d="M13.5 4v3A2 2 0 0 0 15.5 9h3"/>', 20);
const IC_CLOUD = drawn('<path d="M7.5 18.5h9.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.7a4.4 4.4 0 0 0 1.3 8.8Z"/>', 16);
const IC_REPLY = drawn('<path d="M9.5 7 4.5 12l5 5"/><path d="M4.5 12H14a5.5 5.5 0 0 1 5.5 5.5V19"/>', 20);
const IC_SOUND = drawn('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.8 7.8 0 0 1 0 11"/>', 20);
const IC_OPEN = drawn('<path d="M5 12h14M13 6l6 6-6 6"/>', 20);
const IC_UNSEEN = drawn('<path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c5.2 0 8.4 4.3 9.3 6.5a12 12 0 0 1-2.5 3.6M6.6 7.4A12.3 12.3 0 0 0 2.7 12c.9 2.2 4.1 6.5 9.3 6.5a9.3 9.3 0 0 0 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2M4 4l16 16"/>', 20);
const IC_SEEN = drawn('<path d="M2.7 12c.9-2.2 4.1-6.5 9.3-6.5s8.4 4.3 9.3 6.5c-.9 2.2-4.1 6.5-9.3 6.5S3.6 14.2 2.7 12Z"/><circle cx="12" cy="12" r="3"/>', 20);
const IC_ARCHIVE = drawn('<path d="M4 5.5h16v4H4ZM5.5 9.5v9h13v-9M10 13h4"/>', 20);
const IC_CALL = drawn('<path d="M8.6 4.5H6A1.8 1.8 0 0 0 4.2 6.5 15.4 15.4 0 0 0 17.5 19.8a1.8 1.8 0 0 0 2-1.8v-2.6l-4.1-1.7-1.6 2a12.4 12.4 0 0 1-5.5-5.5l2-1.6Z"/>', 19);
const IC_LAPTOP = drawn('<rect x="4.5" y="5.5" width="15" height="10.5" rx="2"/><path d="M2.5 19h19"/>');
const IC_SHUT = drawn('<path d="M6 6l12 12M18 6L6 18"/>', 20);
const IC_DOWN = drawn('<path d="M6 9l6 6 6-6"/>', 16);
const STEP_ICONS = {
  run: '<path d="M5 7l5 5-5 5M12.5 17.5H19"/>',
  read: '<path d="M7 3.5h7l4.5 4.5v12.5H7a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 7 3.5ZM13.5 4v4.5H18"/>',
  edit: '<path d="M4.5 19.5l1-4L16 5l3 3L8.5 18.5ZM14 7l3 3"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
  agent: '<circle cx="12" cy="8" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>',
  other: '<path d="M12 4.5l6.5 3.75v7.5L12 19.5l-6.5-3.75v-7.5Z"/>'
};
const FILE_WORDS = { video: "video", audio: "audio", image: "picture", pdf: "PDF", html: "page", markdown: "text", table: "table", text: "text", archive: "compressed file", unsupported: "file" };
const STEP_KINDS_SAID = 2;
const STEP_WORDS = {
  run: ["ran 1 command", "ran {n} commands"],
  read: ["read 1 file", "read {n} files"],
  edit: ["changed 1 file", "changed {n} files"],
  search: ["searched once", "searched {n} times"],
  agent: ["sent 1 agent", "sent {n} agents"],
  other: ["used 1 tool", "used {n} tools"]
};
const SEAL = `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="30" fill="#1F1D18"/><g transform="translate(13.35 13.35) scale(.733)"><path d="M83.8 49.3L83.8 39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5L16.2 59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L66.3 79.6" fill="none" stroke="#FEFEFC" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle class="seal-dot" cx="81.6" cy="68.2" r="11"/>${SEEK_DOT}</g></svg>`;
const CELL_GROUPS = [["needs", "also waiting on you", false], ["working", "in progress", false], ["done", "ready to see", false], ["held", "waiting for the limit", false]];
const GROUPS = [["needs", "waiting on you", true], ["working", "working", false], ["done", "ready for you to see", false], ["held", "waiting for the limit", false]];
const ROOMS = [["off", "off screen"], ["seen", "already seen"], ["archived", "archived"]];
const SEEN_AT_FIRST = 5;
const KIN_CARRIERS = new Set(["system", "user", "assistant", "question", "result"]);
const KIDS_DRAWN = 5;
const QUIET_NOTES = new Set(["started", "woke", "model_changed", "effort_changed", "account_changed", "windowed", "hung_up"]);
const LOUD_NOTES = new Set(["error", "warning", "exit"]);
const quietNote = (v) => v?.type === "note" && QUIET_NOTES.has(v.subtype);
const WHERE = { mac: "computer", pod: "cloud", phone: "phone" };
const SEEN_KEY = "hive-phone-seen";
const SEEN_TOLD_MS = 3 * 3600 * 1000;
const LANGUAGE_KEY = "hive-phone-language";
const LOOK_KEY = "hive-phone-look";
const DRESS_KEY = "hive-phone-dress";
const SCROLL_KEY = "hive-phone-scroll";
const MISSION_KEY = "hive-phone-mission";
const KEYBOARD_KEY = "hive-phone-keyboard";
const HOMES = new Map([["fleet", "fleet"], ["others", "othersScreen"]]);
const PUSHED = new Set(["othersScreen", "seatScreen", "boardScreen", "settingsScreen", "draftScreen", "pageScreen", "fileScreen"]);
const OVER_SEAT = ["boardScreen", "fileScreen"];
const PICTURES_CEILING = 6;
const BIRTH_WAIT_MS = 60000;
const PICTURE_WAIT_MS = 30000;
const FILES_CEILING = 10;
const FILE_PIECE_BYTES = 3 << 20;
const FILE_BYTES = 50 << 20;
const FILES_CHECK_MS = 8000;
const VOICE_READY_MS = 15000;
const VOICE_WAIT_MS = 180000;
const WAVE_BARS = 40;
const FILE_WAIT_MS = 45000;
const FILE_ROWS = 500;
const SLIDE_MS = 450;
const PEOPLE_FRESH_MS = 60000;
const DOOR_AGAIN_MS = 5000;
const DOOR_WAIT_MS = 10000;
const SWIPE_EDGE = 32;
const SWIPE_DONE = 90;
const SHEET_DONE = 110;
const UNDER = { fleet: { shift: 28, fade: 0.5 }, othersScreen: { shift: 28, fade: 0.5 }, seatScreen: { shift: 24, fade: 0.2 } };
const GROWTH_WINDOW_MS = 3000;
const GROWTH_STEPS = 12;
const PAGE_SOURCES_KEPT = 24;
const PAGE_ANSWER_MS = 5000;

const PT_BR = {
  "your chats, in your pocket, with nobody in between reading them": "seus chats, no bolso, sem ninguém no caminho lendo",
  "invite code": "código de convite",
  "8 letters": "8 letras",
  "this device": "este aparelho",
  "come in": "entrar",
  "the code comes from your Hive on the computer, under \"who gets in\". It works once and closes after five wrong tries. Then the computer asks you to allow this device. The chats of your computer arrive sealed with a key that only allowed devices hold.": "o código sai do seu Hive no computador, em \"portaria\". Vale uma vez e fecha em cinco erros. Depois, o computador pede que você permita este aparelho. Os chats do seu computador chegam fechados com uma chave que só os aparelhos permitidos têm.",
  "settings": "ajustes",
  "no network · showing what you already had": "sem rede · mostrando o que você já tinha",
  "no internet": "sem internet",
  "no connection": "sem conexão",
  "back online": "de volta",
  "no internet. Try again when it is back": "sem internet. Tente de novo quando ela voltar",
  "{lost}. This is what I already had.": "{lost}. Isto é o que eu já tinha.",
  "as soon as it is back, your chats show up here.": "assim que ela voltar, os seus chats aparecem aqui.",
  "try now": "tentar agora",
  "trying…": "tentando…",
  "waiting for the internet": "esperando a internet",
  "waiting for the connection": "esperando a conexão",
  "waiting for the computer": "esperando o computador",
  "write, and I send it when it is back": "escreva, e eu envio quando voltar",
  "goes out when the internet is back": "sai quando a internet voltar",
  "sent": "enviada",
  "no chat has arrived yet": "nenhum chat chegou ainda",
  "open the Hive on the computer with \"my phone\" on: it hands over the keys of the open chats in a few seconds": "abra o Hive no computador com \"meu celular\" ligado: ele entrega as chaves dos chats abertos em alguns segundos",
  "back": "voltar",
  "sealed end to end between the devices you allowed": "fechado de ponta a ponta entre os aparelhos que você permitiu",
  "this chat runs in the cloud, so your server reads it": "este chat roda na nuvem, então o seu servidor lê",
  "your server reads this chat too, to show it in the T3 Code app": "o seu servidor também lê este chat, para mostrar no app T3 Code",
  "Allow this device on {name}. The code there must be {code}": "Permita este aparelho em {name}. O código lá tem de ser {code}",
  "code of this device: {code}": "código deste aparelho: {code}",
  "see what the server keeps": "ver o que o servidor guarda",
  "about this chat": "sobre este chat",
  "search chats": "buscar nos chats",
  "search": "buscar",
  "clear the search": "limpar a busca",
  "no chat with those words": "nenhum chat com essas palavras",
  "1 chat found": "1 chat encontrado",
  "{n} chats found": "{n} chats encontrados",
  "show {n} more": "mostrar mais {n}",
  "{chats} · one is waiting on you": "{chats} · um espera você",
  "picture": "imagem",
  "play {name}": "tocar {name}",
  "open {name}": "abrir {name}",
  "the file is still on its way to the computer": "o arquivo ainda está indo para o computador",
  "ran 1 command": "rodou 1 comando",
  "ran {n} commands": "rodou {n} comandos",
  "read 1 file": "leu 1 arquivo",
  "read {n} files": "leu {n} arquivos",
  "changed 1 file": "mudou 1 arquivo",
  "changed {n} files": "mudou {n} arquivos",
  "searched once": "buscou 1 vez",
  "searched {n} times": "buscou {n} vezes",
  "sent 1 agent": "mandou 1 agente",
  "sent {n} agents": "mandou {n} agentes",
  "used 1 tool": "usou 1 ferramenta",
  "used {n} tools": "usou {n} ferramentas",
  "{a} and {n} more": "{a} e mais {n}",
  "worked for {d}": "trabalhou por {d}",
  "what it did": "o que ele fez",
  "working for {d}": "trabalhando há {d}",
  "{n} s": "{n} s",
  "{h} h {m} min": "{h} h {m} min",
  "copy the message": "copiar a mensagem",
  "what to do with this message": "o que fazer com esta mensagem",
  "what to do with this chat": "o que fazer com este chat",
  "open": "abrir",
  "take off screen": "tirar da tela",
  "put back on screen": "voltar para a tela",
  "archive": "arquivar",
  "close chat": "fechar o chat",
  "close it now": "fechar agora",
  "stop it and close": "parar e fechar",
  "keep it open": "deixar aberto",
  "drag it down here to take it off screen": "arraste até aqui para tirar da tela",
  "let go to take it off screen": "solte para tirar da tela",
  "nothing said here yet": "nada foi dito aqui ainda",
  "the Hive window is not open on your computer": "a janela do Hive não está aberta no computador",
  "the Hive on the computer is older than this page: update it there to move chats from here": "o Hive do computador é mais antigo que esta página: atualize lá para mover chats daqui",
  "this seat cannot be brought back — close it instead": "este chat não dá para arquivar: feche em vez disso",
  "reply to this": "responder a esta",
  "do not reply to this": "não responder a esta",
  "listen": "ouvir",
  "stop reading": "parar de ler",
  "let go to send": "solte para enviar",
  "slide to cancel": "deslize para cancelar",
  "you can pick more than one": "dá para escolher mais de uma",
  "send the answers": "enviar as respostas",
  "write a message": "escreva uma mensagem",
  "today": "hoje",
  "this chat": "este chat",
  "updated the plan": "atualizou o plano",
  "I need a decision": "preciso de uma decisão",
  "talk to the chat": "fale com o chat",
  "stop the turn": "parar o turno",
  "send": "enviar",
  "add a picture": "juntar uma imagem",
  "jump to the end": "ir pro fim",
  "remove": "tirar",
  "notices": "avisos",
  "when a chat stops, this device tells you, if you let it. On an iPhone it only rings with the app closed once you add the Hive to the home screen.": "quando um chat parar, o aparelho avisa, se você deixar. No iPhone, com o app fechado, só toca depois que você põe o Hive na tela de início.",
  "let it tell me": "deixar avisar",
  "ended or asked": "terminou ou perguntou",
  "only when it asks": "só quando pergunta",
  "it rings with the app closed": "toca com o app fechado",
  "it only rings while this page is open: add the Hive to the home screen": "só toca com esta página aberta: ponha o Hive na tela de início",
  "a chat": "um chat",
  "it ended its turn": "terminou o turno",
  "and {n} other chats came back": "e outros {n} chats voltaram",
  "it is waiting on you": "está esperando você",
  "it has something to tell you": "tem um aviso para você",
  "calls": "ligações",
  "a chat can call you when it needs an answer.": "um chat pode ligar para você quando precisa de uma resposta.",
  "call me now": "ligar para mim agora",
  "it rings in a moment. You can lock the screen.": "toca em instantes. Pode bloquear a tela.",
  "it rings in a moment, but the app cannot hear you. Allow the microphone and speech in the settings of the phone.": "toca em instantes, mas o app não pode ouvir você. Libere o microfone e a fala nos ajustes do celular.",
  "the call did not go out. Try again.": "a ligação não saiu. Tente de novo.",
  "leave this device": "sair deste aparelho",
  "erases the keys and the copy of the chats from here. To take the device out for good, revoke it on the computer under \"who gets in\".": "apaga as chaves e a cópia dos chats daqui. Para tirar o aparelho de vez, revogue no computador em \"portaria\".",
  "erase everything here": "apagar tudo daqui",
  "waiting on you": "espera você",
  "ready for you to see": "prontos para você ver",
  "already seen": "já vistos",
  "off screen": "fora da tela",
  "archived": "arquivados",
  "off screen: {n}": "fora da tela: {n}",
  "open on the computer": "abertos no computador",
  "all quiet here": "tudo quieto por aqui",
  "the chats open on your computer show up here": "os chats abertos no seu computador aparecem aqui",
  "nothing here right now": "nada aqui agora",
  "also waiting on you": "também esperam você",
  "in progress": "em andamento",
  "ready to see": "pronto para ver",
  "yesterday": "ontem",
  "decisions waiting on you": "decisões que esperam você",
  "one decision is waiting on you": "uma decisão espera você",
  "{n} decisions are waiting on you": "{n} decisões esperam você",
  "nothing is waiting on you": "nada espera você",
  "talk it over": "conversar",
  "see the {n} options": "ver as {n} opções",
  "answered: {a}": "respondido: {a}",
  "started": "começou",
  "woke": "acordou",
  "Someone": "Alguém",
  "Open the thread": "Abrir a thread",
  "slept": "dormiu",
  "answer": "responder",
  "ready": "pronto",
  "idle": "parado",
  "in {title}": "em {title}",
  "1 subchat": "1 subchat",
  "{n} subchats": "{n} subchats",
  "working": "trabalhando",
  "computer": "computador",
  "cloud": "nuvem",
  "phone": "celular",
  "now": "agora",
  "{n} min": "{n} min",
  "{n} h": "{n} h",
  "sent a picture": "mandou uma imagem",
  "(picture {n})": "(imagem {n})",
  "you: ": "você: ",
  "nothing online": "nada online",
  "{m} online": "{m} online",
  "{m} online · cloud awake": "{m} online · nuvem acordada",
  "{m} waiting on you": "{m} esperam você",
  "1 waiting on you": "1 espera você",
  "no recent message": "sem mensagem recente",
  "closed": "encerrado",
  "loading what came before": "carregando o que veio antes",
  "the start of this conversation stayed on the computer: only what happened after it arrives here": "o começo desta conversa ficou no computador: aqui só chega o que aconteceu depois",
  "the answer stopped midway": "a resposta parou no meio",
  "the AI service is overloaded now": "o serviço da IA está sobrecarregado agora",
  "too many requests at the same time": "muitos pedidos ao mesmo tempo",
  "the login of this chat was not accepted": "a conta deste chat não foi aceita",
  "the conversation got too long for this model": "a conversa ficou longa demais para este modelo",
  "the connection dropped": "a conexão caiu",
  "the AI service failed": "o serviço da IA falhou",
  "something went wrong on the way": "algo deu errado no caminho",
  "continue": "continuar",
  "go on from where you stopped": "continue de onde parou",
  "see the error": "ver o erro",
  "hide the error": "esconder o erro",
  "edit": "editar",
  "did not arrive": "não chegou",
  "sending again": "enviando de novo",
  "waiting for the limit": "esperando o limite voltar",
  "on hold": "em espera",
  "back {when}": "volta {when}",
  "due back {when}": "devia ter voltado {when}",
  "after that, send a message": "depois disso, mande uma mensagem",
  "send a message and the chat goes on": "mande uma mensagem e o chat continua",
  "and goes on by itself": "e continua sozinho",
  "and waits for your message": "e espera sua mensagem",
  "any moment now": "a qualquer momento",
  "in {n} min": "em {n} min",
  "in {h} h {m} min": "em {h} h {m} min",
  "in {n} h": "em {n} h",
  "in {n} days": "em {n} dias",
  "go on by itself": "continuar sozinho",
  "your message goes out {when}": "sua mensagem sai {when}",
  "the chat did not say when it goes on": "o chat não disse quando continua",
  "the Hive on the computer is older than this page: update it there to change this": "o Hive do computador é mais antigo que esta página: atualize lá para mudar isto",
  "no account has room left": "todas as contas estão no limite",
  "the limit was due back {when}. Send a message and the chat goes on": "o limite devia ter voltado {when}. Mande uma mensagem e o chat continua",
  "the chat waits for an account to have room again": "o chat espera uma conta ter espaço de novo",
  "at {hour}": "às {hour}",
  "tomorrow at {hour}": "amanhã às {hour}",
  "{day} at {hour}": "{day} às {hour}",
  "edited": "editada",
  "the chat did not take it: {e}": "o chat não recebeu: {e}",
  "close": "fechar",
  "a message sealed with a key this device does not have": "uma mensagem fechada com uma chave que este aparelho não tem",
  "asked it to stop": "pediu para parar",
  "{who} accepted, the chats are connected": "{who} aceitou, os chats estão conectados",
  "{who} did not accept the connection": "{who} não aceitou a conexão",
  "the connection with {who} is over": "a conexão com {who} acabou",
  "the chat called: {t}": "o chat chamou: {t}",
  "hung up the call": "desligou a ligação",
  "it called you": "ligou para você",
  "will call you": "vai ligar para você",
  "call canceled": "ligação cancelada",
  "called, and you did not pick up": "ligou, e você não atendeu",
  "called you": "ligou para você",
  "it said": "disse",
  "you said": "você disse",
  "today, {hour}": "hoje, {hour}",
  "tomorrow, {hour}": "amanhã, {hour}",
  "Cancel the call": "Cancelar a ligação",
  "the call was not canceled: {e}": "a ligação não foi cancelada: {e}",
  "showed a page": "mostrou uma página",
  "full screen": "tela cheia",
  "drawing the page…": "montando a página…",
  "a page this device cannot open": "página que este aparelho não abre",
  "this page is too big for the phone; open it on the computer": "esta página é grande demais pro celular; abra no computador",
  "the page was no longer on the computer": "a página não estava mais no computador",
  "the page tried to open another address and was closed": "a página tentou abrir outro endereço e foi fechada",
  "show again": "mostrar de novo",
  "a picture this device cannot open": "este aparelho não abre esta imagem",
  "this picture is no longer on the computer": "esta imagem não existe mais no computador",
  "this picture does not fit the phone: see it on the computer": "esta imagem é grande demais para o celular: veja no computador",
  "this picture did not get here from the computer": "esta imagem não chegou do computador",
  "the picture did not come": "a imagem não veio",
  "the picture did not come · try again": "a imagem não veio · tentar de novo",
  "{n} pictures of this turn are no longer on the computer": "{n} imagens desta rodada não existem mais no computador",
  "question": "pergunta",
  "recommended": "recomendada",
  "another answer: write it below": "outra resposta: escreva embaixo",
  "copy": "copiar",
  "copied": "copiado",
  "that opens on the computer": "isso abre no computador",
  "open in another app": "abrir em outro app",
  "video": "vídeo",
  "audio": "áudio",
  "table": "tabela",
  "text": "texto",
  "file": "arquivo",
  "compressed file": "arquivo compactado",
  "{got} of {size}": "{got} de {size}",
  "1 page": "1 página",
  "{n} pages": "{n} páginas",
  "page {n} of {all}": "página {n} de {all}",
  "only the first {size} of {all}": "só os primeiros {size} de {all}",
  "only the first {n} rows of {all}": "só as primeiras {n} linhas de {all}",
  "this phone does not show this kind of file": "este celular não mostra este tipo de arquivo",
  "this phone does not show this kind of file: open it on the computer": "este celular não mostra este tipo de arquivo: abra no computador",
  "the computer does not have this file": "o computador não tem este arquivo",
  "this file is outside the chat's folder: open it on the computer": "este arquivo está fora da pasta do chat: abra no computador",
  "the chat is not open on the computer: open it there and tap the file again": "o chat não está aberto no computador: abra lá e toque no arquivo de novo",
  "this file is too big for the phone: open it on the computer": "este arquivo é grande demais para o celular: abra no computador",
  "the file changed on the way here": "o arquivo mudou no caminho até aqui",
  "the file did not come from the computer": "o arquivo não veio do computador",
  "the Hive on the computer is older than this page: update it there to open files here": "o Hive do computador é mais antigo que esta página: atualize lá para abrir arquivos aqui",
  "this chat runs on another person's computer: the file stays there": "este chat roda no computador de outra pessoa: o arquivo fica lá",
  "online": "online",
  "away": "fora",
  "this device was taken out of the Hive on the computer": "este aparelho foi tirado do Hive no computador",
  "this browser does not give notices": "este navegador não avisa",
  "notices on": "avisos ligados",
  "notices blocked by the system": "avisos bloqueados no sistema",
  "erase the keys and the chats from this device?": "apagar as chaves e os chats deste aparelho?",
  "asked the chat to stop": "pedi para parar",
  "what the hive keeps of this chat:": "o que o hive guarda deste chat:",
  "title": "título",
  "keys": "chaves",
  "(wrapped per device)": "(embrulhadas por aparelho)",
  "{n} events, the last one:": "{n} eventos, o último:",
  "new chat": "chat novo",
  "what should this chat do?": "o que este chat deve fazer?",
  "write it below and send: the computer opens the chat and names it": "escreva embaixo e mande: o computador abre o chat e dá nome a ele",
  "the mission": "a missão",
  "the Hive on the computer is older than this page: update it there to send pictures with a new chat": "o Hive do computador é mais antigo que esta página: atualize lá para mandar imagens num chat novo",
  "talk instead of typing": "falar em vez de digitar",
  "drop the recording": "descartar a gravação",
  "finish and turn into text": "terminar e virar texto",
  "go ahead": "pode falar",
  "I am listening": "estou ouvindo",
  "opening the microphone": "abrindo o microfone",
  "turning it into text": "passando para texto",
  "on your computer": "no seu computador",
  "type instead of talking": "escrever em vez de falar",
  "done talking": "terminei de falar",
  "try again": "tentar de novo",
  "opening the microphone…": "abrindo o microfone…",
  "recording": "gravando",
  "turning it into text on your computer…": "virando texto no seu computador…",
  "there is no network right now": "sem rede agora",
  "still writing the last recording": "ainda escrevendo a gravação anterior",
  "that was too quick: tap, talk, then tap again": "foi rápido demais: toque, fale e toque de novo",
  "I heard nothing": "não ouvi nada",
  "I could not make out any words": "não entendi nenhuma palavra",
  "what you said is waiting in {n}": "o que você falou está esperando em {n}",
  "the microphone is blocked: allow it for the Hive in the settings of this device": "o microfone está bloqueado: libere para o Hive nos ajustes deste aparelho",
  "this device has no microphone the Hive can use": "este aparelho não tem um microfone que o Hive possa usar",
  "another app is using the microphone": "outro app está usando o microfone",
  "the Hive on the computer is older than this page: update it there to talk instead of typing": "o Hive do computador é mais antigo que esta página: atualize lá para falar em vez de digitar",
  "dictation is off on the computer: turn it on in the preferences there, under Dictation": "o ditado está desligado no computador: ligue nas preferências de lá, em Ditado",
  "dictation does not run on that computer": "o ditado não roda nesse computador",
  "dictation is not set up on the computer yet: finish it in the preferences there, under Dictation": "o ditado ainda não está pronto no computador: termine nas preferências de lá, em Ditado",
  "the computer did not answer in time": "o computador não respondeu a tempo",
  "a picture did not reach the computer: add it again": "uma imagem não chegou ao computador: junte de novo",
  "a file did not reach the computer: add it again": "um arquivo não chegou ao computador: junte de novo",
  "the Hive on the computer is older than this page: update it there to send files with a new chat": "o Hive do computador é mais antigo que esta página: atualize lá para mandar arquivos num chat novo",
  "up to {n} files in one message": "no máximo {n} arquivos por mensagem",
  "the Hive on the computer is older than this page: update it there to send files": "o Hive do computador é mais antigo que esta página: atualize lá para mandar arquivos",
  "that file is over the attachment limit": "esse arquivo passa do limite de anexo",
  "your computer is not listening right now: open the Hive there first": "seu computador não está ouvindo agora: abra o Hive lá primeiro",
  "the chat did not open": "o chat não abriu",
  "the computer could not start it. Your message is kept": "o computador não conseguiu começar. Sua mensagem está guardada",
  "your computer does not answer": "seu computador não responde",
  "open the Hive there and try again. Your message is kept": "abra o Hive nele e tente de novo. Sua mensagem está guardada",
  "this device has no network. Your message is kept": "este aparelho está sem internet. Sua mensagem está guardada",
  "the chat did not open. Your message is in the new chat": "o chat não abriu. Sua mensagem está no chat novo",
  "the computer is taking its time; the chat shows up in the list when it opens": "o computador está demorando; o chat aparece na lista quando abrir",
  "the command list arrives with the chat's first turn": "a lista de comandos chega com o primeiro turno do chat",
  "no other chat to mention": "nenhum outro chat pra mencionar",
  "searching the chat's directory…": "buscando no diretório do chat…",
  "nothing with that name in the chat's directory": "nada com esse nome no diretório do chat",
  "asking the computer who is on the team…": "perguntando ao computador quem está no time…",
  "nobody on the team by that name": "ninguém no time com esse nome",
  "your computer is not listening right now": "seu computador não está ouvindo agora",
  "up to {n} pictures in one message": "no máximo {n} imagens por mensagem",
  "that is not a picture": "isso não é uma imagem",
  "page": "página",
  "fetching from the computer…": "buscando no computador…",
  "this browser cannot show pages; open it on the computer": "este navegador não mostra páginas; abra no computador",
  "model": "modelo",
  "effort": "esforço",
  "account": "conta",
  "repo": "repositório",
  "auto": "auto",
  "default": "padrão",
  "asking the chat what it can run…": "perguntando ao chat o que ele roda…",
  "asking the computer what it can run…": "perguntando ao computador o que ele roda…",
  "the computer did not say what it can run": "o computador não disse o que ele roda",
  "which model": "qual modelo",
  "how hard should it think": "quanto esforço",
  "which login": "qual conta",
  "which repository": "qual repositório",
  "this model has no levels": "este modelo não tem níveis",
  "this chat did not say what it can run": "este chat não disse o que consegue rodar",
  "no login on the computer for this agent": "nenhuma conta no computador pra este agente",
  "the chat did not answer in time": "o chat não respondeu a tempo",
  "changed: {v}": "trocado: {v}",
  "the account default": "o padrão da conta",
  "board": "quadro",
  "waiting for you": "esperando você",
  "being done": "fazendo",
  "in line": "na fila",
  "finished": "prontos",
  "the AI does not want to do it: {why}": "a IA não quer fazer: {why}",
  "nobody took it": "sem ninguém",
  "it is ready": "está pronto",
  "nothing asked yet. What you ask in this chat shows up here, with who is doing it.": "nada pedido ainda. O que você pede nesta conversa aparece aqui, com quem está fazendo.",
  "asking the chat for its board…": "buscando o quadro deste chat…",
  "you, {when}": "você, {when}",
  "it came onto the board": "entrou no quadro",
  "in line: {why}": "na fila: {why}",
  "it was started": "começou a ser feito",
  "it asked you: {what}": "perguntou a você: {what}",
  "you wrote: {what}": "você escreveu: {what}",
  "you took it off": "você tirou do quadro",
  "you brought it back": "você trouxe de volta",
  "you passed it to: {chat}": "você passou para: {chat}",
  "it is done": "ficou pronto",
  "see the proof": "ver a prova",
  "fine by me": "tudo bem",
  "I still want it": "quero mesmo assim",
  "ask again": "pedir de novo",
  "answer in the chat": "responder na conversa",
  "pass to another chat": "passar para outro chat",
  "not needed any more": "não precisa mais",
  "which chat takes it": "qual chat assume",
  "Please do this one now: {title}": "Pode fazer este agora: {title}",
  "I still want this one: {title}": "Quero este mesmo assim: {title}",
  "off the board: {title}": "saiu do quadro: {title}",
  "undo": "desfazer",
  "the board did not take it. Try again": "o quadro não salvou a mudança. Tente de novo",
  "passed to: {chat}": "passou para: {chat}",
  "open the board": "abrir o quadro",
  "which repository? (as the computer knows it)": "qual repositório? (como o computador conhece)"
};

let language = "en";
function pickLanguage(said) {
  const asked = String(said || "");
  if (asked) { language = asked; try { localStorage.setItem(LANGUAGE_KEY, asked); } catch {} return; }
  let kept = "";
  try { kept = localStorage.getItem(LANGUAGE_KEY) || ""; } catch {}
  language = kept || navigator.language || "en";
}
const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, key) => (vars && key in vars ? String(vars[key]) : m));
const t = (text, vars) => fill(/^pt/i.test(language) ? (PT_BR[text] ?? text) : text, vars);
const locale = () => (/^pt/i.test(language) ? "pt-BR" : "en-US");
const clock = (at) => new Date(at || 0).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

const raised = (text) => `${text.charAt(0).toLocaleUpperCase()}${text.slice(1)}`;

function paintStatic() {
  document.documentElement.lang = locale();
  for (const el of document.querySelectorAll("[data-t]")) {
    if (!el.dataset.tSource) el.dataset.tSource = el.textContent;
    el.textContent = t(el.dataset.tSource);
  }
  for (const attr of ["placeholder", "aria-label", "title"]) {
    for (const el of document.querySelectorAll(`[data-t-${attr}]`)) el.setAttribute(attr, raised(t(el.getAttribute(`data-t-${attr}`))));
  }
}

function openDb() {
  return new Promise((done, fail) => {
    const asked = indexedDB.open(DB, 1);
    asked.onupgradeneeded = () => asked.result.createObjectStore("kept");
    asked.onsuccess = () => done(asked.result);
    asked.onerror = () => fail(asked.error);
  });
}

const MIRRORED = new Set(["identity", "seatKeys"]);
const mirrorKey = (key) => `hive-phone:${key}`;

async function idbStore() {
  let db = null;
  try { db = await openDb(); } catch {}
  const run = (mode, job) => new Promise((done, fail) => {
    if (!db) return done(undefined);
    let tx;
    try { tx = db.transaction("kept", mode); } catch (wrong) { return fail(wrong); }
    const req = job(tx.objectStore("kept"));
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
  const mirrored = (key) => { try { const held = localStorage.getItem(mirrorKey(key)); return held ? JSON.parse(held) : undefined; } catch { return undefined; } };
  return {
    async get(key) {
      let held;
      try { held = await run("readonly", (kept) => kept.get(key)); } catch {}
      if (held === undefined || held === null) held = MIRRORED.has(key) ? mirrored(key) : undefined;
      return held;
    },
    async set(key, value) {
      if (MIRRORED.has(key)) { try { localStorage.setItem(mirrorKey(key), JSON.stringify(value)); } catch {} }
      try { await run("readwrite", (kept) => kept.put(value, key)); } catch {}
    },
    async clear() {
      for (const key of MIRRORED) { try { localStorage.removeItem(mirrorKey(key)); } catch {} }
      try { await run("readwrite", (kept) => kept.clear()); } catch {}
    }
  };
}

const cellOn = () => document.body.classList.contains("look-cell");

function dressStatic() {
  $("find").setAttribute("data-t-placeholder", cellOn() ? "search" : "search chats");
  $("typed").setAttribute("data-t-placeholder", cellOn() ? (net.lost ? "write, and I send it when it is back" : "write a message") : "talk to the chat");
  $("draftTyped").setAttribute("data-t-placeholder", cellOn() ? "write a message" : "the mission");
  paintStatic();
}

const net = createNet({
  seen: () => !document.hidden,
  online: () => navigator.onLine,
  moved: (how) => netMoved(how)
});

pickLanguage();
dressStatic();

const store = await idbStore();
let device = await Device.restore({ name: "phone", store });
const unsent = createUnsent(store);
const goingOut = new Map();
const tellRecents = createRecents();
await unsent.load();
let shown = "";
let streamUp = false;
const SEAT_BOX = { screen: "seatScreen", form: "compose", typed: "typed", tray: "tray", talk: "talk", voice: "voice", pictures: [], files: [], coming: 0, emptied: 0 };
const DRAFT_BOX = { screen: "draftScreen", form: "draftCompose", typed: "draftTyped", tray: "draftTray", talk: "draftTalk", voice: "draftVoice", pictures: [], files: [], coming: 0, emptied: 0 };
let whereWanted = "local";
let pendingBirth = null;
let born = null;
let macSeen = { at: 0, job: null };
let warmed = "";
let people = { at: 0, list: [], job: null };
let fileSearch = { timer: null, q: null };
let pageShown = null;
const catalogs = new Map();
const offers = createOffers({
  store,
  bring: (have) => device.offers(have),
  ask: async () => {
    const mac = macOnline();
    if (!mac) throw new Error(t("your computer is not listening right now"));
    return { from: mac.fingerprint, offer: await device.ask(mac.fingerprint, "providers", {}, { timeoutMs: 40000 }) };
  },
  computer: () => macOnline()?.fingerprint || "",
  changed: () => { if ($("draftScreen").classList.contains("on")) paintDraftPills(offers.data); }
});
await offers.restore();
let draftPick = { agent: "", model: "", account: "", repo: "" };
const scrolled = new Map();
try { for (const [id, at] of JSON.parse(sessionStorage.getItem(SCROLL_KEY) || "[]")) scrolled.set(id, at); sessionStorage.removeItem(SCROLL_KEY); } catch {}
let stick = true;
let liveWaits = "";
let seen = {};
try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}"); } catch {}
const pageSources = new Map();
const pageFrames = new Map();
const pageGrowth = new WeakMap();
const wasIn = new Map();
const openFolds = new Set();
const openSteps = new Set();
let synced = false;
const roomsWide = new Set();
const seenTold = new Map();
let asked = "";
let settled = "";
let liveSince = 0;
const WANTS_KEY = "hive.phone.notices";
const NAMES_CACHE = "hive-phone-names";
const NAMES_FILE = "/phone/names.json";
let namesKept = "";
let pushArmed = "";
let arming = null;

function show(id, { over = "" } = {}) {
  const main = document.querySelector("main");
  main.scrollLeft = 0;
  main.scrollTop = 0;
  if (dictation.into && dictation.into.box.screen !== id) dictation.leave();
  closeSheets();
  closeViewer();
  if (id !== "fileScreen") leaveFile();
  const focused = document.activeElement;
  if (focused && focused !== document.body && !$(id).contains(focused)) focused.blur();
  if (PUSHED.has(id)) {
    $("fleet").classList.add("on", "under");
    for (const other of PUSHED) {
      $(other).classList.toggle("on", other === id || other === over);
      $(other).classList.toggle("under", other === over);
      $(other).toggleAttribute("inert", other === over);
    }
    return;
  }
  for (const one of document.querySelectorAll(".screen")) {
    one.classList.toggle("on", one.id === id);
    one.classList.remove("under");
    one.removeAttribute("inert");
  }
  $("fleet").classList.remove("under");
}

const seatCovered = () => OVER_SEAT.some((id) => $(id).classList.contains("on"));

const underSeat = () => (whereAmI().from === "others" ? "othersScreen" : "");

const whereAmI = () => (history.state && typeof history.state === "object" ? history.state : { screen: "fleet" });

function addressOf(state) {
  if (state.screen === "seat") return `${location.pathname}?open=${encodeURIComponent(state.id)}`;
  if (state.screen === "board") return `${location.pathname}?open=${encodeURIComponent(state.id)}&view=board`;
  return state.screen === "fleet" ? location.pathname : `${location.pathname}#${state.screen}`;
}

function land(state, { replace = false } = {}) {
  const url = addressOf(state);
  if (replace) history.replaceState(state, "", url);
  else history.pushState(state, "", url);
}

let askedBack = false;

function goBack() {
  rememberScroll();
  if (whereAmI().screen === "fleet") { arrive({ screen: "fleet" }); return; }
  askedBack = true;
  history.back();
}

function arrive(state) {
  if (state.screen === "board" && device?.seats.has(state.id)) { openBoard(state.id, { push: false }); return; }
  if (state.screen === "seat" && shown === state.id && seatCovered()) { show("seatScreen", { over: underSeat() }); return; }
  if (state.screen === "seat" && device?.seats.has(state.id)) { paintSeat(state.id); return; }
  leaveUnborn();
  if (state.screen !== "draft") coolTheMac();
  if (state.screen === "settings") { paintSettings(); show("settingsScreen"); return; }
  if (state.screen === "draft") { shown = ""; paintDraft(); show("draftScreen"); return; }
  if (state.screen === "render" && state.seat && state.blob && device?.seats.has(state.seat)) { openRenderedPage(state, { push: false }); return; }
  if (state.screen === "file" && state.path && device?.seats.has(state.seat)) { openFile(state, { push: false }); return; }
  dropRenderedPage();
  shown = "";
  pageShown = null;
  deck.settle();
  show(HOMES.get(state.screen) || "fleet");
  paintFleet();
  renewal.settle();
}

const noMotion = matchMedia("(prefers-reduced-motion: reduce)");
const morph = createMorph({ doc: document, able: () => cellOn() && !noMotion.matches && !document.hidden });
const STILL_MS = 400;

function withoutMotion(change) {
  document.body.classList.add("still");
  change();
  clearTimeout(withoutMotion.timer);
  withoutMotion.timer = setTimeout(() => document.body.classList.remove("still"), STILL_MS);
}

window.addEventListener("popstate", (event) => {
  lift.close();
  hush();
  rememberScroll();
  const state = whereAmI();
  const alreadyMoved = event.hasUAVisualTransition || (systemSwipesBack(navigator) && !askedBack);
  askedBack = false;
  if (alreadyMoved) withoutMotion(() => arrive(state));
  else arrive(state);
});

function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("on");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("toast").classList.remove("on"), 2600);
}

function profile() {
  const mine = (device?.people || []).filter((one) => one.person === device.person && (one.profile?.avatar || one.profile?.look));
  const mac = mine.find((one) => one.kind === "mac") || mine[0];
  return mac?.profile || { avatar: "", wear: "", language: "" };
}

const dayNow = matchMedia("(prefers-color-scheme: light)");
let dress = null;
let dressMark = "";

function wearDress() {
  const root = document.documentElement;
  const slot = cellOn() ? slotOf(dress, dayNow.matches) : null;
  document.body.classList.toggle("day", !!slot?.light);
  document.body.dataset.texture = slot?.texture || "dots";
  const vars = slot ? dressVars(slot) : {};
  for (const name of DRESS_VARS) {
    if (vars[name]) root.style.setProperty(name, vars[name]);
    else root.style.removeProperty(name);
  }
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor;
}

function keepDress(next) {
  const mark = JSON.stringify(next);
  if (mark === dressMark) return;
  dressMark = mark;
  dress = next;
  const kept = next && Object.fromEntries(["day", "night"].map((time) => [time, { light: next[time].light, texture: next[time].texture, vars: dressVars(next[time]) }]));
  try { localStorage.setItem(DRESS_KEY, JSON.stringify(kept)); } catch {}
  wearDress();
}

dayNow.addEventListener("change", wearDress);

function followLook() {
  if (!device?.people?.length) return;
  const mine = profile();
  const on = mine.look === "cell";
  if (cellOn() !== on) {
    document.body.classList.toggle("look-cell", on);
    try { localStorage.setItem(LOOK_KEY, on ? "cell" : ""); } catch {}
    $("face").dataset.key = "";
    dressMark = "";
    dressStatic();
    if (shown) { settled = ""; $("thread").replaceChildren(); askPaint({ thread: true }); }
  }
  keepDress(on ? cleanDress(mine.dress) : null);
}

function followLanguage() {
  const said = profile().language;
  followLook();
  if (said && said !== language) { pickLanguage(said); paintStatic(); }
}

$("seatNet").innerHTML = OPEN_SEAL;
$("noNetHex").innerHTML = OPEN_SEAL;
$("noComputer").innerHTML = IC_LAPTOP;

const offline = createOfflineStage({
  still: () => noMotion.matches || document.hidden || !cellOn(),
  face: () => $("face"),
  mini: () => $("seatNet"),
  sky: () => document.querySelector("#fleet > .sky"),
  floorOfFace: () => ($("deck").hidden ? $("face").getBoundingClientRect().bottom + 16 : Math.max($("deck").getBoundingClientRect().top, $("face").getBoundingClientRect().bottom + 4)),
  floorOfMini: () => $("seatNet").closest(".bar").getBoundingClientRect().bottom,
  screen: () => (isOn("seatScreen") && !$("seatScreen").classList.contains("under") ? "seat" : isOn("fleet") && !$("fleet").classList.contains("under") ? "fleet" : "")
});

function netMoved({ lost, first, settled }) {
  dressStatic();
  paintFleet();
  if (shown) paintThread();
  if (!cellOn()) return offline.rest();
  if (lost) offline.lose({ first });
  else if (settled) offline.rest();
  else offline.regain();
}

function paintFace() {
  const me = profile();
  const spec = (me.avatar && parseAvatar(me.avatar)) || avatarFor(device?.person || "hive");
  spec.wear = me.wear || "";
  const key = cellOn() ? "seal" : `${me.avatar}|${me.wear}|${device?.person}`;
  if ($("face").dataset.key === key) return;
  $("face").dataset.key = key;
  $("face").innerHTML = cellOn() ? SEAL : avatarSvg(spec, { size: 36, title: device?.person || "" });
}

const BUZZES = { hold: 16, done: 12, wrong: [12, 60, 12] };

function feel(touch) {
  if (window.toolsAppHaptic) return window.toolsAppHaptic(touch);
  try { navigator.vibrate?.(BUZZES[touch] || 8); } catch {}
}

const tap = () => feel("tap");

const folded = (text) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const spell = (ms) => {
  const s = Math.floor(ms / 1000);
  if (s < 60) return t("{n} s", { n: Math.max(1, s) });
  if (s < 3600) return t("{n} min", { n: Math.floor(s / 60) });
  return t("{h} h {m} min", { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) });
};

async function copyOut(text, button) {
  try { await navigator.clipboard.writeText(text); } catch { return; }
  tap();
  if (!button) return toast(t("copied"));
  button.classList.add("copied");
  setTimeout(() => button.classList.remove("copied"), 1400);
}

const ago = (at) => {
  if (!at) return "";
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 50) return t("now");
  if (s < 3600) return t("{n} min", { n: Math.round(s / 60) });
  if (s < 86400) return t("{n} h", { n: Math.round(s / 3600) });
  return new Date(at).toLocaleDateString(locale(), { day: "2-digit", month: "short" });
};

const daysSince = (at) => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);

function stampOf(at) {
  if (!at) return "";
  const days = daysSince(at);
  if (days < 1) return clock(at);
  if (days === 1) return t("yesterday");
  return new Date(at).toLocaleDateString(locale(), days < 7 ? { weekday: "long" } : { day: "2-digit", month: "short" }).replace(/-feira$/, "");
}

function answeredFromAPhone(held, id) {
  const refused = new Set(held.events.filter((one) => one.value?.type === "intent-done" && one.value.ok === false).map((one) => one.value.n));
  return held.intents.some((one) => one.intent?.type === "answer" && one.intent.id === id && !refused.has(one.n));
}

function openQuestion(held) {
  let open = null;
  for (const one of held?.events || []) {
    if (one.locked) continue;
    if (one.value?.type === "question") open = one.value;
    if (one.value?.type === "question-closed" && open && open.id === one.value.id) open = null;
  }
  return open && answeredFromAPhone(held, open.id) ? null : open;
}

function lastAt(held) {
  const last = held?.events.at(-1);
  return Math.max(last ? saidAt(last) : 0, held?.intents.at(-1)?.at || 0);
}

function askedAt(held) {
  const last = held?.events.findLast((one) => !one.locked && one.value?.type === "user");
  return last ? saidAt(last) : lastAt(held) || Date.now();
}

function heldState(seat, told, last) {
  const limit = limitOf(told, { at: saidAt });
  if (!limit) return "working";
  return limit.goesOn || (seen[seat.id] || 0) < last.seq ? "held" : "asleep";
}

function stateOf(seat, held) {
  if (seat.closedAt || !seat.online) return "asleep";
  if (openQuestion(held)) return "needs";
  const told = (held?.events || []).filter((one) => !one.locked && one.value?.type !== "intent-done");
  const last = told.findLast((one) => !quietNote(one.value) && !isLimitNote(one.value));
  if (!last) return "working";
  if (isSpent(last.value)) return heldState(seat, told, last);
  if (last.value?.type === "result") return (seen[seat.id] || 0) >= last.seq ? "asleep" : "done";
  if (last.value?.type === "note" && ["exit", "slept", "interrupted"].includes(last.value.subtype)) return "asleep";
  return "working";
}

function unreadOf(seat, held) {
  const floor = seen[seat.id] || 0;
  const fresh = (held?.events || []).filter((one) => !one.locked && one.seq > floor && !isSpent(one.value) && ["assistant", "question", "shot", "page", "buzz", "call"].includes(one.value?.type));
  return new Set(fresh.map((one) => (one.value.told ? `message-${one.value.told}` : one.seq))).size;
}

const betweenChats = (v) => v?.type === "user" && !!v.from && (device.seats.has(v.from) || OUTSIDE.test(v.from) || String(v.text || "").startsWith("(the hive, for "));

const notMine = (v) => betweenChats(v) || isWakeUp(v);

const withoutPreamble = (text) => String(text || "").replace(/^\(the hive, for [^)]*\)\s*/, "").trim();

function stoppedMidway(held) {
  const last = held?.events.findLast((one) => !one.locked && ["user", "assistant", "tool", "result"].includes(one.value?.type));
  return last?.value.type === "result" && !!last.value.error && !isSpent(last.value);
}

function saidShort(written) {
  const { text, papers } = splitAttached(written);
  return text.trim() ? text : papers.map((one) => one.name).join(", ");
}

function lastLine(held) {
  const q = openQuestion(held);
  if (q) return { text: q.questions?.[0]?.question || "", hot: true };
  const limit = limitOf(held?.events || [], { at: saidAt });
  if (limit) return { ...limitLine(limit, { say: t, locale: locale() }), hot: false };
  if (stoppedMidway(held)) return { text: raised(t("the answer stopped midway")), hot: false };
  const last = held?.events.filter((one) => !one.locked && !isSpent(one.value) && ["assistant", "user", "page", "buzz", "call", ...(cellOn() ? [] : ["shot"])].includes(one.value?.type) && !notMine(one.value)).at(-1);
  if (!last) return { text: "", hot: false };
  if (last.value.type === "shot") return { text: t("sent a picture"), hot: false };
  if (last.value.type === "page") return { text: `${t("showed a page")} · ${pageTitleOf(last.value.title)}`, hot: false };
  if (last.value.type === "buzz") return { text: last.value.text, hot: true };
  if (last.value.type === "call") return { text: last.value.text, hot: !last.value.at };
  const plain = labelsOnly(last.value.type === "user" ? saidShort(splitQuote(typedIn(last.value)).text) : cellOn() ? namesOnly(last.value.text, last.value.pictures) : last.value.text).replace(/```[\s\S]*?```/g, " ").replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "").replace(/[*`#>]+/g, "").replace(/(^|\s)_+|_+(?=\s|$)/g, "$1").replace(/\s+/g, " ").trim();
  const note = slackOf(last.value);
  const speaker = note ? `${note.who || t("Someone")}: ` : last.value.type === "user" ? t("you: ") : "";
  return { text: `${speaker}${plain.slice(0, 200) || (last.value.pictures?.length ? t("picture") : "")}`, hot: false };
}

function runsOn(held) {
  const on = { model: "", effort: "", account: "", agent: "" };
  for (const one of held?.events || []) {
    if (one.locked) continue;
    const v = one.value || {};
    if (v.type === "system") { on.model = v.model || on.model; on.effort = v.effort || on.effort; on.agent = v.agent || on.agent; }
    if (v.type === "note" && v.subtype === "model_changed" && v.model !== undefined) on.model = v.model;
    if (v.type === "note" && v.subtype === "effort_changed" && v.level !== undefined) on.effort = v.level;
    if (v.type === "note" && v.subtype === "account_changed" && v.account !== undefined) on.account = v.account;
  }
  return on;
}

const shortModel = (value) => {
  const plain = String(value || "").split("/").pop().replace(/^claude-/, "");
  const named = plain.match(/^(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?!\d)/);
  return named ? `${named[1][0].toUpperCase()}${named[1].slice(1)} ${[named[2], named[3]].filter(Boolean).join(".")}` : plain.slice(0, 22);
};

const sentence = (text) => `${String(text || "").slice(0, 1).toUpperCase()}${String(text || "").slice(1)}`;

const seatShown = () => device?.seats.get(shown) || (!synced && device?.replica.has(shown) ? { id: shown, online: true } : undefined);

function paintPills() {
  const seat = seatShown();
  if (!seat) { $("pills").hidden = true; return; }
  const on = runsOn(device.replica.get(shown));
  const known = catalogs.get(shown);
  const account = on.account || known?.current?.account || "";
  $("pills").hidden = false;
  $("pillModel").textContent = on.model ? shortModel(on.model) : t("default");
  $("pillModel").title = t("model");
  $("pillEffort").textContent = sentence(on.effort || known?.current?.effort || t("auto"));
  $("pillEffort").title = t("effort");
  $("pillAccount").hidden = seat.runnerKind !== "mac" || !account;
  $("pillAccount").textContent = account;
  $("pillAccount").title = t("account");
}

function awaitDone(seatId, n, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const kept = device.replica.get(seatId);
    const already = kept?.events.find((one) => one.value?.type === "intent-done" && one.value.n === n);
    if (already) return already.value.ok ? resolve(already.value.reply || {}) : reject(new Error(already.value.error || "no"));
    const timer = setTimeout(() => { off(); reject(new Error(t("the chat did not answer in time"))); }, timeoutMs);
    const off = device.listen((note) => {
      if (note.kind !== "event" || note.seat !== seatId || note.value?.type !== "intent-done" || note.value.n !== n) return;
      clearTimeout(timer);
      off();
      if (note.value.ok) resolve(note.value.reply || {});
      else reject(new Error(note.value.error || "no"));
    });
  });
}

async function control(seatId, payload, timeoutMs) {
  const said = await device.intend(seatId, { type: "control", ...payload });
  paintThread();
  return awaitDone(seatId, said.n, timeoutMs);
}

async function catalogOf(seatId, refresh = false) {
  const known = catalogs.get(seatId);
  if (known && !refresh && Date.now() - known.at < 5 * 60 * 1000) return known;
  const reply = await control(seatId, { op: "catalog", ...(refresh ? { refresh: true } : {}) }, 30000);
  const held = { at: Date.now(), ...catalogIn(reply) };
  catalogs.set(seatId, held);
  return held;
}

const runsOnTheMac = (seatId) => device.seats.get(seatId)?.runnerKind === "mac";

function modelsAtHand(seatId, on) {
  const kept = catalogs.get(seatId);
  if (kept?.models.length) return kept;
  return runsOnTheMac(seatId) && offers.data ? modelsFrom(offers.data, on.agent) : null;
}

async function modelsOf(seatId, on) {
  const known = runsOnTheMac(seatId) ? modelsFrom(await offers.list().catch(() => null), on.agent) : null;
  return known || catalogOf(seatId);
}

function readyTheModels() {
  if (runsOnTheMac(shown)) offers.list().catch(() => {});
}

let typedBefore = null;

function openSheet(id) {
  typedBefore = keyboard?.up && isField(document.activeElement) ? document.activeElement : null;
  document.activeElement?.blur?.();
  $(id).classList.add("on");
  $(id).querySelector(".sheet").focus({ preventScroll: true });
}

function closeSheet(id) {
  const field = $(id).classList.contains("on") ? typedBefore : null;
  $(id).classList.remove("on");
  typedBefore = null;
  field?.focus({ preventScroll: true });
}

function closeSheets() {
  typedBefore = null;
  for (const one of document.querySelectorAll(".sheetWrap.on")) one.classList.remove("on");
}

function closePicker() {
  closeSheet("picker");
}

function sheetRow({ label, hint = "", value = "", picked = false, next = false, onPick }) {
  const row = document.createElement(onPick ? "button" : "div");
  if (onPick) row.type = "button";
  row.className = `pk ${picked ? "on" : ""}`;
  row.innerHTML = `<span class="w"><span class="up"></span><small></small></span><span class="v"></span>${next ? IC_NEXT : `<span class="tick">${IC_CHECK}</span>`}`;
  row.querySelector(".w span").textContent = label;
  row.querySelector("small").textContent = hint;
  row.querySelector(".v").textContent = value;
  if (onPick) row.onclick = () => { tap(); onPick(); };
  if (picked) row.setAttribute("aria-current", "true");
  return row;
}

const KID_SAYS = { needs: "answer", working: "working", held: "on hold", done: "ready", asleep: "idle" };

const kidsOf = (id) => fleetRows().find((one) => one.seat.id === id)?.kids || [];

function kidRow(one, { hint = "", onPick }) {
  const row = sheetRow({ label: one.held?.title || one.seat.id, hint, value: t(KID_SAYS[one.state]), next: true, onPick });
  const mark = document.createElement("i");
  mark.className = `mark st-${one.state}`;
  row.prepend(mark);
  row.classList.add("kid");
  return row;
}

function openKids() {
  const kids = kidsOf(shown);
  if (!kids.length) return;
  headPicker(kidsSaid(kids), device.replica.get(shown)?.title || shown);
  $("pickerList").replaceChildren(...kids.map((one) => kidRow(one, { hint: one.summary.line.text || "", onPick: () => { closeSheets(); openSeat(one.seat.id); } })));
  openSheet("picker");
}

function paintKids() {
  const kids = shown === BEING_BORN ? [] : kidsOf(shown);
  const mark = kids.map((one) => one.state).join("|");
  const strip = $("seatKids");
  $("seatScreen").classList.toggle("withKids", kids.length > 0 && !cellOn());
  strip.hidden = !kids.length || cellOn();
  if (!kids.length || strip.dataset.mark === `${language}|${mark}`) return;
  strip.dataset.mark = `${language}|${mark}`;
  strip.querySelector(".kids").innerHTML = kidMarks(kids);
  strip.querySelector(".n").textContent = kids.some((one) => one.state === "needs") ? kidsWaiting(kids) : kidsSaid(kids);
}

function paintAbout() {
  const seat = device?.seats.get(shown);
  if (!seat) return;
  const held = device.replica.get(shown);
  const on = runsOn(held);
  const account = on.account || catalogs.get(shown)?.current?.account || "";
  const into = (kind) => () => { closeSheet("about"); pickForSeat(kind); };
  $("aboutTitle").textContent = held?.title || shown;
  $("aboutMeta").textContent = whereRuns(seat);
  const rows = [
    sheetRow({ label: t("model"), value: on.model ? shortModel(on.model) : t("default"), next: true, onPick: into("model") }),
    sheetRow({ label: t("effort"), value: sentence(on.effort || catalogs.get(shown)?.current?.effort || t("auto")), next: true, onPick: into("effort") })
  ];
  if (seat.runnerKind === "mac") rows.push(sheetRow({ label: t("account"), value: account, next: true, onPick: into("account") }));
  const kids = kidsOf(shown);
  if (kids.length) {
    const said = document.createElement("div");
    said.className = "grp2 up";
    said.textContent = kidsSaid(kids);
    rows.push(said, ...kids.map((one) => kidRow(one, { onPick: () => { closeSheets(); openSeat(one.seat.id); } })));
  }
  $("aboutList").replaceChildren(...rows);
  $("aboutSealed").textContent = whoReads(seat);
  $("peek").classList.remove("on");
}

function whoReads(seat) {
  if (seat.runnerKind === "pod") return t("this chat runs in the cloud, so your server reads it");
  const hosted = (device.people || []).some((one) => one.hosted && seat.readers.includes(one.fingerprint));
  return hosted ? t("your server reads this chat too, to show it in the T3 Code app") : t("sealed end to end between the devices you allowed");
}

const whereRuns = (seat) => (seat?.closedAt ? t("closed") : `${t(WHERE[seat?.runnerKind] || "computer")} · ${seat?.online ? t("online") : t("away")}`);

function openAbout() {
  if (shown === BEING_BORN) return;
  paintAbout();
  openSheet("about");
}

function headPicker(title, meta, { waiting = false, landed = false } = {}) {
  $("pickerTitle").textContent = title;
  $("pickerMeta").textContent = meta;
  for (const look of ["shine", "up"]) $("pickerMeta").classList.toggle(look, waiting);
  $("pickerList").classList.toggle("landed", landed);
}

function openPicker({ title, meta = "", items, current, none, onPick }) {
  const list = $("pickerList");
  const waited = $("picker").classList.contains("on") && list.querySelector(".rowghosts") ? list.offsetHeight : 0;
  headPicker(title, meta, { landed: waited > 0 });
  list.innerHTML = "";
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "none up";
    empty.textContent = none || "";
    list.appendChild(empty);
  }
  let group = null;
  for (const item of items) {
    if (item.group && item.group !== group) {
      group = item.group;
      const cap = document.createElement("div");
      cap.className = "grp2";
      cap.textContent = group;
      list.appendChild(cap);
    }
    list.appendChild(sheetRow({ label: item.label, hint: item.hint, picked: item.value === current, onPick: () => { closePicker(); onPick(item.value); } }));
  }
  if (!$("picker").classList.contains("on")) return openSheet("picker");
  if (waited && waited !== list.offsetHeight && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    list.animate([{ height: `${waited}px` }, { height: `${list.offsetHeight}px` }], { duration: 280, easing: "cubic-bezier(.17, .84, .44, 1)" });
  }
}

const ROWS_EXPECTED = { model: 6, effort: 5, account: 2 };

function pickerWaiting(title, text, kind) {
  const ghosts = document.createElement("div");
  ghosts.className = "rowghosts";
  for (let at = 0; at < ROWS_EXPECTED[kind]; at += 1) {
    const row = document.createElement("i");
    row.style.setProperty("--at", at);
    ghosts.append(row);
  }
  headPicker(title, text, { waiting: true });
  $("pickerList").replaceChildren(ghosts);
  openSheet("picker");
}

async function pickForSeat(kind) {
  if (!shown) return;
  const seatId = shown;
  const on = runsOn(device.replica.get(seatId));
  const titles = { model: t("which model"), effort: t("how hard should it think"), account: t("which login") };
  const ready = kind === "account" ? runsOnTheMac(seatId) && offers.data : modelsAtHand(seatId, on);
  if (!ready) pickerWaiting(titles[kind], kind === "account" || runsOnTheMac(seatId) ? t("asking the computer what it can run…") : t("asking the chat what it can run…"), kind);
  try {
    if (kind === "account") {
      const [known, said] = ready ? [catalogs.get(seatId), await offers.list()] : await Promise.all([catalogOf(seatId).catch(() => null), offers.list()]);
      const agent = on.agent || known?.agent || said.defaultAgent || "claude";
      const found = (said.agents || []).find((one) => one.id === agent);
      const accounts = (found?.accounts || []).filter((one) => one.loggedIn !== false).map((one) => ({ value: one.name, label: one.name }));
      if (shown !== seatId) return;
      openPicker({ title: titles.account, meta: found?.label || agent, items: accounts, current: on.account || known?.current?.account || "", none: t("no login on the computer for this agent"), onPick: (account) => switchSeat(seatId, { op: "setAccount", account }, account) });
      return;
    }
    const known = ready || await modelsOf(seatId, on);
    if (ready) readyTheModels();
    if (shown !== seatId || (!ready && !$("picker").classList.contains("on"))) return;
    const model = on.model || known.current?.model || "";
    const row = modelRow(known.models, model);
    if (kind === "model") {
      const items = known.models.map((one) => ({ value: one.value, label: one.value === "default" ? t("the account default") : one.label || one.value, group: one.group || "", hint: "" }));
      openPicker({ title: titles.model, meta: sentence(known.agent || on.agent || ""), items, current: row?.value || "", none: t("this chat did not say what it can run"), onPick: (picked) => switchSeat(seatId, { op: "setModel", model: picked }, items.find((one) => one.value === picked)?.label || shortModel(picked)) });
      return;
    }
    const thinks = row || modelRow(known.models, "");
    const levels = (thinks?.efforts || []).map((one) => ({ value: one, label: sentence(one), hint: one === thinks?.defaultEffort ? t("default") : "" }));
    openPicker({ title: titles.effort, meta: shortModel(model), items: levels, current: on.effort || known.current?.effort || "", none: t("this model has no levels"), onPick: (level) => switchSeat(seatId, { op: "setEffort", level }, level) });
  } catch (wrong) {
    closePicker();
    toast(wrong.message);
  }
}

async function switchSeat(seatId, payload, said) {
  try {
    await control(seatId, payload);
    catalogs.delete(seatId);
    toast(t("changed: {v}", { v: said }));
    paintPills();
  } catch (wrong) { toast(wrong.message); }
}

function draftAgent(said) {
  return draftPick.agent || said?.defaultAgent || (said?.agents || []).find((one) => one.ready)?.id || "claude";
}

function paintDraftPills(said) {
  const agent = draftAgent(said);
  const found = (said?.agents || []).find((one) => one.id === agent);
  $("draftModel").textContent = draftPick.model ? shortModel(draftPick.model) : t("model");
  $("draftModel").title = t("model");
  $("draftAccount").hidden = whereWanted !== "local";
  $("draftAccount").textContent = draftPick.account || found?.accounts?.[0]?.name || t("account");
  $("draftAccount").title = t("account");
  $("draftRepo").hidden = whereWanted !== "cloud";
  $("draftRepo").textContent = draftPick.repo || t("repo");
  $("draftRepo").title = t("repo");
}

async function pickForDraft(kind) {
  if (kind === "repo") {
    const repo = window.prompt(t("which repository? (as the computer knows it)"), draftPick.repo || "");
    if (repo !== null) { draftPick.repo = repo.trim(); paintDraftPills(offers.data); }
    return;
  }
  const ready = !!offers.data;
  if (!ready) pickerWaiting(kind === "model" ? t("which model") : t("which login"), t("asking the computer what it can run…"), kind);
  try {
    const said = await offers.list();
    if (!ready && !$("picker").classList.contains("on")) return;
    const agent = draftAgent(said);
    const found = (said.agents || []).find((one) => one.id === agent);
    if (kind === "model") {
      const items = (said.models?.[agent] || []).map((one) => ({ value: one.value, label: one.value === "default" ? t("the account default") : one.label || one.value, group: one.group || "", hint: "" }));
      openPicker({ title: t("which model"), meta: found?.label || agent, items, current: draftPick.model, none: found?.why || t("the computer did not say what it can run"), onPick: (model) => { draftPick.model = model === "default" ? "" : model; draftPick.agent = agent; paintDraftPills(said); warmTheMac(); } });
      return;
    }
    const accounts = (found?.accounts || []).filter((one) => one.loggedIn !== false).map((one) => ({ value: one.name, label: one.name }));
    openPicker({ title: t("which login"), meta: found?.label || agent, items: accounts, current: draftPick.account || accounts[0]?.value || "", none: t("no login on the computer for this agent"), onPick: (account) => { draftPick.account = account; draftPick.agent = agent; paintDraftPills(said); warmTheMac(); } });
  } catch (wrong) {
    closePicker();
    toast(wrong.message);
  }
}

function slashOf(held) {
  let names = [];
  for (const one of held?.events || []) {
    if (one.locked) continue;
    if (one.value?.type === "system" && Array.isArray(one.value.slash)) names = one.value.slash;
    if (one.value?.type === "commands" && Array.isArray(one.value.names)) names = one.value.names;
  }
  return names;
}

const door = { let: new Set(), shut: new Map(), code: "", asking: false, timer: 0 };

const macsOnline = () => (device?.people || []).filter((one) => one.person === device.person && one.kind === "mac" && one.online && one.agreer);

async function knockAt(mac) {
  try {
    await device.ask(mac.fingerprint, "door", {}, { timeoutMs: DOOR_WAIT_MS });
    door.let.add(mac.fingerprint);
    door.shut.delete(mac.fingerprint);
  } catch (wrong) { if (wrong.waiting) door.shut.set(mac.fingerprint, mac.name); }
}

async function knock() {
  clearTimeout(door.timer);
  const macs = macsOnline().filter((one) => !door.let.has(one.fingerprint));
  if (door.asking || !macs.length) return;
  door.asking = true;
  await Promise.all(macs.map(knockAt));
  door.code = door.shut.size ? await device.checkCode() : "";
  door.asking = false;
  if (door.code) door.timer = setTimeout(knock, DOOR_AGAIN_MS);
  paintDoor();
}

function paintDoor() {
  $("letIn").hidden = !door.code;
  $("letIn").textContent = door.code ? t("Allow this device on {name}. The code there must be {code}", { name: [...door.shut.values()].join(" + "), code: door.code }) : "";
  $("noSeats").hidden = !!door.code || !synced || (device?.seats.size || 0) > 0 || (cellOn() && !net.up);
}

function macOnline() {
  return macsOnline()[0] || null;
}

const sayWrong = (wrong) => toast(lostNetwork(wrong.message) ? raised(t("no internet. Try again when it is back")) : wrong.message);

function sayUnder(el, text) {
  if (el.textContent === text) return;
  const turns = el.dataset.net !== net.says && !!el.textContent;
  el.dataset.net = net.says;
  el.textContent = text;
  if (turns && !noMotion.matches) el.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
}

function paintHeader(rows = device ? fleetRows() : []) {
  const mine = (device?.people || []).filter((one) => one.person === device.person && one.kind !== "phone");
  const macs = mine.filter((one) => one.kind === "mac" && one.online).map((one) => one.name);
  const podUp = mine.some((one) => one.kind === "pod" && one.online);
  const online = macs.length > 0 || podUp;
  const named = macs.length ? macs.join(" + ") : t("cloud");
  const where = online ? (macs.length && podUp ? t("{m} online · cloud awake", { m: named }) : t("{m} online", { m: named })) : t("nothing online");
  const needs = rows.filter((one) => !one.child && one.state === "needs").length;
  $("machineDot").classList.toggle("off", !online);
  if (cellOn()) {
    const waiting = needs ? (needs === 1 ? t("one decision is waiting on you") : t("{n} decisions are waiting on you", { n: needs })) : t("nothing is waiting on you");
    const stuck = !net.says && rows.some((one) => one.summary.stuck);
    const usual = online || !synced ? waiting : `${waiting} · ${where}`;
    sayUnder($("fleetSub"), raised(net.lost ? t("{lost}. This is what I already had.", { lost: t(net.says) }) : net.back ? t(net.says) : stuck ? t("your computer does not answer") : usual));
    $("noComputer").hidden = !stuck;
    $("face").classList.toggle("off", !online);
  } else $("fleetSub").textContent = needs ? `${where} · ${needs === 1 ? t("1 waiting on you") : t("{m} waiting on you", { m: needs })}` : where;
  $("offline").hidden = streamUp || !synced;
  $("offline2").hidden = streamUp || !synced;
  if (device) { followLanguage(); paintFace(); }
  if ($("draftScreen").classList.contains("on")) paintDraft();
}

const ORDER_WAIT_MS = 20000;

const orders = createOrders({
  painted: () => paintFleet(),
  send: (id, act) => {
    const seat = device.seats.get(id);
    const computer = computerOf(seat);
    if (!computer) throw new Error("your computer is not listening right now");
    return device.ask(computer.fingerprint, "place", { seat: id, name: device.replica.get(id)?.name || id, where: seat.runnerKind === "pod" ? "cloud" : "local", act }, { timeoutMs: ORDER_WAIT_MS });
  }
});

async function order(id, act) {
  try { await orders.give(id, act); }
  catch (wrong) {
    feel("wrong");
    toast(raised(t(/does not answer that/.test(wrong.message) ? "the Hive on the computer is older than this page: update it there to move chats from here" : lostNetwork(wrong.message) ? "did not arrive" : wrong.message)));
  }
}

const summaries = new WeakMap();

const seatNamed = (name) => (device.seats.has(name) ? name : [...device.replica].find(([id, held]) => held.name === name && device.seats.has(id))?.[0] || "");

const openerOf = (held) => held?.parent ?? (held?.events.findLast((one) => !one.locked && KIN_CARRIERS.has(one.value?.type))?.value.by || "");

function parentOf(seat, held) {
  const met = new Set([seat.id]);
  let at = openerOf(held);
  while (at && !met.has(at)) {
    const one = device.seats.get(at);
    if (one && !one.closedAt) return one.id;
    met.add(at);
    at = one ? openerOf(device.replica.get(at)) : "";
  }
  return "";
}

function isUnder(id, top) {
  const met = new Set();
  for (let at = id; at && !met.has(at); at = parentOf(device.seats.get(at) || { id: at }, device.replica.get(at))) {
    if (at === top) return at !== id;
    met.add(at);
  }
  return false;
}

function familyOf(rows) {
  const above = new Map(rows.map((one) => [one.seat.id, parentOf(one.seat, one.held)]));
  const rootOf = (id) => {
    const met = new Set([id]);
    let at = id;
    while (above.get(at) && !met.has(above.get(at))) { at = above.get(at); met.add(at); }
    return at;
  };
  const kids = new Map();
  for (const one of rows) {
    const root = rootOf(one.seat.id);
    if (root === one.seat.id || one.seat.closedAt) continue;
    kids.set(root, [...(kids.get(root) || []), one]);
  }
  return { above, kids };
}

const KID_ORDER = ["needs", "working", "held", "done", "asleep"];

function withFamily(rows) {
  const { above, kids } = familyOf(rows);
  return rows.map((one) => {
    const mine = (kids.get(one.seat.id) || []).sort((a, b) => KID_ORDER.indexOf(a.state) - KID_ORDER.indexOf(b.state) || b.summary.at - a.summary.at);
    const asking = one.state === "needs" ? null : mine.find((kid) => kid.state === "needs") || null;
    const state = asking ? "needs" : one.state === "asleep" && mine.some((kid) => kid.state === "working") ? "working" : one.state;
    const opener = openerOf(one.held);
    const child = !!above.get(one.seat.id) || (!!one.seat.closedAt && opener !== one.seat.id && device.seats.has(opener));
    return { ...one, state, kids: mine, asking, child, stray: !child && !one.seat.closedAt && !!opener, place: placeOf(one.held, mine.map((kid) => kid.held)), going: orders.goingTo(one) };
  });
}

function fleetRows() {
  return withFamily([...device.seats.values()].map((seat) => {
    const held = device.replica.get(seat.id);
    const summary = summaryOf(seat, held);
    return { seat, held, state: summary.state, summary };
  }));
}

function summaryOf(seat, held) {
  const mark = `${held?.events.length}|${held?.intents.length}|${held?.lastSeq}|${held?.title}|${seen[seat.id] || 0}|${seat.online}|${seat.closedAt}|${language}|${cellOn()}`;
  const kept = held && summaries.get(held);
  if (kept?.mark === mark && !(kept.tired && Date.now() - kept.madeAt >= LIMIT_SETTLES_MS)) return kept;
  const at = lastAt(held);
  const stuck = cellOn() && stuckWithoutComputer({ seat, at, midway: () => stateOf({ ...seat, online: true }, held) === "working" });
  const state = stuck ? "working" : stateOf(seat, held);
  const tired = state === "held" || isSpent(held?.events.findLast((one) => !one.locked && one.value?.type === "result")?.value);
  const summary = { mark, madeAt: Date.now(), tired, state, stuck, at, since: askedAt(held), line: lastLine(held), unread: state === "asleep" ? 0 : unreadOf(seat, held) };
  if (held) summaries.set(held, summary);
  return summary;
}

const keyed = (box) => new Map([...box.children].map((el) => [el.dataset.key, el]));

const FLEET_UNDER_EVERY_MS = 1500;
let paintAsked = { fleet: false, thread: false, frame: 0 };
let fleetWaits = 0;
let fleetPaintedAt = 0;

function askPaint({ fleet = false, thread = false }) {
  paintAsked.fleet ||= fleet;
  paintAsked.thread ||= thread;
  if (paintAsked.frame) return;
  paintAsked.frame = requestAnimationFrame(paintAskedNow);
}

function paintAskedNow() {
  const { fleet, thread } = paintAsked;
  paintAsked = { fleet: false, thread: false, frame: 0 };
  if (thread) paintThread();
  if (!fleet || (fleetWaits && shown)) return;
  const waited = Date.now() - fleetPaintedAt;
  if (shown && waited < FLEET_UNDER_EVERY_MS) {
    fleetWaits = setTimeout(() => { fleetWaits = 0; askPaint({ fleet: true }); }, FLEET_UNDER_EVERY_MS - waited);
    return;
  }
  paintFleet();
}

const spoken = new WeakMap();

function wordsOf(held) {
  if (!held) return [];
  const mark = `${held.events.length}|${held.lastSeq}`;
  const kept = spoken.get(held);
  if (kept?.mark === mark) return kept.words;
  const words = held.events.filter((one) => !one.locked && ["assistant", "user"].includes(one.value?.type) && !isWakeUp(one.value)).map((one) => (slackOf(one.value)?.text ?? String(one.value.text || ""))).map((text) => ({ text, plain: folded(text) }));
  spoken.set(held, { mark, words });
  return words;
}

function foundIn(held, title, wanted) {
  const said = wordsOf(held).findLast((one) => one.plain.includes(wanted));
  if (!said) return folded(title).includes(wanted) ? { snippet: null } : null;
  if (said.plain.length !== said.text.length) return { snippet: { before: said.text.slice(0, 160), hit: "", after: "" } };
  const at = said.plain.indexOf(wanted);
  const from = at < 32 ? 0 : said.text.indexOf(" ", at - 30) + 1;
  const start = from > at || from === 0 ? Math.max(0, Math.min(at, from)) : from;
  return { snippet: { before: `${start ? "…" : ""}${said.text.slice(start, at)}`, hit: said.text.slice(at, at + wanted.length), after: said.text.slice(at + wanted.length, at + 160) } };
}

function fleetRow(id) {
  const el = document.createElement("button");
  el.type = "button";
  el.innerHTML = `<span class="mark"></span><span class="t"></span><span class="when"><span class="kids"></span><span class="cloud"></span><span class="ago up"></span></span><span class="m"></span>`;
  el.dataset.seat = id;
  el.onclick = () => {
    const kid = fleetRows().find((one) => one.seat.id === id)?.asking;
    openSeat(id);
    if (kid) openSeat(kid.seat.id);
  };
  return el;
}

const kidMarks = (kids) => kids.slice(0, KIDS_DRAWN).map((one) => `<i class="mark st-${one.state}"></i>`).join("") + (kids.length > KIDS_DRAWN ? `<b>+${kids.length - KIDS_DRAWN}</b>` : "");

const kidsSaid = (kids) => (kids.length === 1 ? t("1 subchat") : t("{n} subchats", { n: kids.length }));

const kidsWaiting = (kids) => t("{chats} · one is waiting on you", { chats: kidsSaid(kids) });

function paintRow(el, item) {
  const { line, at } = item.summary;
  const { seat, state } = item;
  const { stuck } = item.summary;
  el.className = `row st-${state} ${item.last ? "last" : ""}`;
  el.querySelector(":scope > .mark").className = `mark st-${state} ${stuck ? "stuck" : ""}`;
  el.querySelector(".t").textContent = item.held?.title || seat.id;
  el.querySelector(".cloud").innerHTML = seat.runnerKind === "pod" ? IC_CLOUD : "";
  const kids = item.kids || [];
  const drawn = el.querySelector(".kids");
  drawn.innerHTML = kidMarks(kids);
  if (kids.length) drawn.setAttribute("aria-label", kidsSaid(kids));
  else drawn.removeAttribute("aria-label");
  const when = el.querySelector(".ago");
  when.textContent = seat.closedAt && item.place !== ARCHIVED ? t("closed") : cellOn() ? stampOf(at) : state === "needs" ? t("answer") : state === "working" ? spell(Date.now() - item.summary.since) : ago(at);
  when.classList.toggle("shine", !cellOn() && state === "working");
  const m = el.querySelector(".m");
  if (item.snippet) {
    const hit = document.createElement("mark");
    hit.textContent = item.snippet.hit;
    m.replaceChildren(item.snippet.before, hit, item.snippet.after);
  } else if (item.asking) m.textContent = `${item.asking.held?.title || item.asking.seat.id}: ${item.asking.summary.line.text}`;
  else if (stuck) m.textContent = raised(t("waiting for the computer"));
  else if (line.lit) m.replaceChildren(Object.assign(document.createElement("em"), { textContent: line.lit }), line.text.slice(line.lit.length));
  else m.textContent = line.text || t("no recent message");
}

function decisionsOf(rows) {
  return rows.filter((one) => one.state === "needs" && !one.child).map((one) => {
    const from = one.asking || one;
    const v = openQuestion(from.held);
    return { ...one, card: { key: `${from.seat.id}/${v?.id}`, seat: from.seat.id, under: one.asking ? one.seat.id : "", title: from.held?.title || from.seat.id, v } };
  }).filter((one) => one.card.v);
}

const deck = createDeck({
  box: $("deck"),
  t,
  tap,
  onTalk: ({ seat, under }) => {
    if (under) openSeat(under);
    openSeat(seat);
  },
  onAnswer: async ({ seat, v }, label) => {
    try {
      await device.intend(seat, { type: "answer", id: v.id, answers: answersOf(v.questions, [new Set([label])]) });
      toast(t("answered: {a}", { a: withoutAdvice(label) }));
      askPaint({ fleet: true });
      return true;
    } catch (wrong) { sayWrong(wrong); return false; }
  }
});

const newest = (a, b) => b.summary.at - a.summary.at;

const groupRows = (key, label, mine, hot = false) => [
  { kind: "grp", key, label, hot },
  ...mine.map((one, at) => ({ kind: "row", key: `r-${one.seat.id}`, last: at === mine.length - 1, ...one }))
];

const BUTTONS = new Map([["more", "more up"]]);

function newLine(item) {
  if (item.kind === "row") return fleetRow(item.seat.id);
  const el = document.createElement(BUTTONS.has(item.kind) ? "button" : "div");
  if (BUTTONS.has(item.kind)) { el.type = "button"; el.className = BUTTONS.get(item.kind); }
  return el;
}

function paintLine(el, item) {
  if (item.kind === "row") { paintRow(el, item); return; }
  if (item.kind === "grp") { el.className = `grp up ${item.hot ? "hot" : ""}`; el.textContent = item.label; return; }
  el.onclick = item.onTap;
  el.textContent = item.text;
}

let rowsHeld = false;

function letRowsGo() {
  rowsHeld = false;
  paintFleet();
}

function paintLines(list, wanted) {
  if (rowsHeld) return;
  const keep = new Set(wanted.map((one) => one.key));
  for (const el of [...list.children]) if (!keep.has(el.dataset.key)) el.remove();
  const present = keyed(list);
  let cursor = null;
  for (const item of wanted) {
    const el = present.get(item.key) || newLine(item);
    el.dataset.key = item.key;
    if (cursor ? cursor.nextSibling !== el : list.firstChild !== el) list.insertBefore(el, cursor ? cursor.nextSibling : list.firstChild);
    cursor = el;
    paintLine(el, item);
  }
}

function screenLines(rows, inDeck) {
  const mine = rows.filter((one) => !one.child && !inDeck.has(one.seat.id) && roomOf(one) === "screen");
  const told = screenTold(rows);
  const wanted = [];
  for (const [state, label, hot] of cellOn() ? CELL_GROUPS : GROUPS) {
    if (told && state !== "needs") continue;
    const some = mine.filter((one) => one.state === state).sort(newest);
    if (some.length) wanted.push(...groupRows(`g-${state}`, t(label), some, hot));
  }
  const open = told ? mine.filter((one) => one.state !== "needs").sort(byPlace) : [];
  if (open.length) wanted.push(...groupRows("g-screen", t("open on the computer"), open));
  return wanted;
}

const othersOf = (rows) => rows.filter((one) => !one.child && !["screen", "closed"].includes(roomOf(one)));

function paintOffScreen(others) {
  const off = others.filter((one) => roomOf(one) === "off").length;
  const button = $("offScreen");
  button.hidden = !others.length && !carry.on;
  $("offCount").textContent = off > 99 ? "99+" : String(off);
  $("offCount").hidden = !off;
  button.setAttribute("aria-label", off ? t("off screen: {n}", { n: off }) : t("off screen"));
}

function openOthers() {
  tap();
  land({ screen: "others" });
  show("othersScreen");
  $("othersScroll").scrollTop = 0;
  paintOthers();
}

function paintOthers(rows = fleetRows()) {
  const others = othersOf(rows);
  const wanted = [];
  for (const [room, label] of ROOMS) {
    const mine = others.filter((one) => roomOf(one) === room).sort(newest);
    if (!mine.length) continue;
    const few = room === "off" || roomsWide.has(room) || mine.length <= SEEN_AT_FIRST + 1 ? mine : mine.slice(0, SEEN_AT_FIRST);
    const [head, ...lines] = groupRows(`g-${room}`, t(label), few);
    wanted.push(...(room === "off" ? lines : [head, ...lines]));
    if (few.length < mine.length) wanted.push({ kind: "more", key: `more-${room}`, text: t("show {n} more", { n: mine.length - few.length }), onTap: () => { roomsWide.add(room); paintOthers(); } });
  }
  paintLines($("othersList"), wanted);
  $("noOthers").hidden = wanted.length > 0;
}

function paintFleet() {
  if (!device) return;
  fleetPaintedAt = Date.now();
  const seats = [...device.seats.values()];
  const empty = !seats.length;
  const cut = cellOn() && empty && net.lost;
  const asking = cellOn() && empty && !net.lost && !net.up;
  $("noNet").hidden = !cut;
  document.body.classList.toggle("nothing-kept", cut);
  $("noNetSays").textContent = t(net.says || "no internet");
  $("ghosts").hidden = (synced && !asking) || !empty;
  $("noSeats").hidden = !!door.code || !synced || !empty || cut || asking;
  const rows = fleetRows();
  const q = folded(asked.trim());
  const cards = cellOn() && !q ? decisionsOf(rows).sort(newest) : [];
  deck.paint(cards.map((one) => one.card));
  const onDeck = new Set(deck.shown());
  const inDeck = new Set(cards.filter((one) => onDeck.has(one.card.key)).map((one) => one.seat.id));
  const found = q ? rows.map((one) => ({ ...one, ...foundIn(one.held, one.held?.title || one.seat.id, q) })).filter((one) => one.snippet !== undefined).sort(newest) : [];
  const wanted = q ? [] : screenLines(rows, inDeck);
  if (found.length) wanted.push(...groupRows("g-found", found.length === 1 ? t("1 chat found") : t("{n} chats found", { n: found.length }), found));
  $("noFound").hidden = !q || found.length > 0;
  $("noneOpen").hidden = !!q || !seats.length || wanted.length > 0 || cards.length > 0;
  const others = othersOf(rows);
  paintOffScreen(others);
  paintLines($("list"), wanted);
  if (isOn("othersScreen")) paintOthers(rows);
  paintHeader(rows);
  if (shown) paintKids();
  if (synced || rows.length) tellRecents(recentChats(rows));
  notifyTurns(rows);
}

function notifyTurns(rows) {
  for (const one of rows) {
    const was = wasIn.get(one.seat.id) || "";
    const now = one.state;
    wasIn.set(one.seat.id, now);
    if (was === now || !wasIn.armed) continue;
    if (now === "needs" && !one.asking) buzz(one.held?.title || one.seat.id, one.summary.line.text, one.seat.id);
    if ((now === "done" || (now === "held" && was === "working")) && !one.child && wants().done) buzz(one.held?.title || one.seat.id, one.summary.line.text || t("it ended its turn"), one.seat.id);
  }
  wasIn.armed = true;
  keepNamesForTheWorker(rows);
}

function wants() {
  let held;
  try { held = JSON.parse(localStorage.getItem(WANTS_KEY) || "null"); } catch {}
  return { needs: true, done: held?.done !== false };
}

function keepWants(next) {
  try { localStorage.setItem(WANTS_KEY, JSON.stringify(next)); } catch {}
}

async function keepNamesForTheWorker(rows) {
  if (!self.caches) return;
  const names = Object.fromEntries(rows.map((one) => [one.seat.id, one.held?.title || one.seat.id]));
  const body = JSON.stringify({ names, words: { chat: t("a chat"), done: t("it ended its turn"), needs: t("it is waiting on you"), buzz: t("it has something to tell you"), call: t("it called you"), more: t("and {n} other chats came back") } });
  if (body === namesKept) return;
  namesKept = body;
  try {
    const cache = await caches.open(NAMES_CACHE);
    await cache.put(new Request(NAMES_FILE), new Response(body, { headers: { "content-type": "application/json" } }));
  } catch {}
}

const keyBytes = (text) => {
  const padded = String(text).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at += 1) out[at] = binary.charCodeAt(at);
  return out;
};

const b64Of = (buffer) => {
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

function armNotices() {
  if (!arming) arming = reallyArmNotices().finally(() => { arming = null; });
  return arming;
}

async function reallyArmNotices() {
  pushArmed = "";
  if (!device?.paired || !("Notification" in window) || Notification.permission !== "granted") return;
  const registration = (await navigator.serviceWorker?.getRegistration("/phone/")) || (await navigator.serviceWorker?.ready);
  if (!registration?.pushManager) return;
  try {
    const { key } = await device.noticesKey();
    const held = (await registration.pushManager.getSubscription()) || (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    await device.takeNotices({ endpoint: held.endpoint, p256dh: b64Of(held.getKey("p256dh")), auth: b64Of(held.getKey("auth")) }, wants());
    pushArmed = "on";
  } catch (wrong) {
    pushArmed = "off";
    console.log("notices failed:", wrong.message);
  }
  paintSettings();
}

async function buzz(title, body, seat) {
  if (!("Notification" in window) || Notification.permission !== "granted" || document.visibilityState === "visible") return;
  try {
    const registration = await navigator.serviceWorker?.getRegistration("/phone/");
    if (registration) await registration.showNotification(title, { body, tag: `seat-${seat}`, data: { seat }, icon: "/phone/icon-180.png", badge: "/phone/icon-180.png" });
    else new Notification(title, { body, tag: `seat-${seat}` });
  } catch {}
}

const pictures = createPictures({
  fetch: (seat, id) => device.getBlob(seat, id),
  urlOf: (bytes, mime) => URL.createObjectURL(new Blob([bytes], { type: mime || "image/png" })),
  drop: (url) => URL.revokeObjectURL(url)
});

let picturesTrim = null;
function trimPicturesSoon() {
  if (picturesTrim) return;
  picturesTrim = setTimeout(() => {
    picturesTrim = null;
    const onScreen = new Set([...document.images].map((img) => img.src));
    pictures.trim((url) => onScreen.has(url));
  }, 1000);
}

const GONE_SAID = {
  missing: "this picture is no longer on the computer",
  big: "this picture does not fit the phone: see it on the computer",
  late: "this picture did not get here from the computer",
  sealed: "a picture this device cannot open"
};

const whenNear = new WeakMap();
const watchNear = (root) => ("IntersectionObserver" in window ? new IntersectionObserver((seen, watch) => {
  for (const one of seen) {
    if (!one.isIntersecting) continue;
    watch.unobserve(one.target);
    whenNear.get(one.target)?.();
  }
}, { root, rootMargin: "900px 0px" }) : null);
const nearby = watchNear($("thread"));

function sizeFrame(frame, w, h) {
  if (!w || !h) return;
  frame.style.setProperty("--r", String(w / h));
  frame.style.setProperty("--w", `${w}px`);
}

function keepPlace(frame, change) {
  const thread = $("thread");
  const above = frame.isConnected && frame.getBoundingClientRect().bottom < thread.getBoundingClientRect().top + 60;
  const before = thread.scrollHeight;
  change();
  if (stick) toTheEnd();
  else if (above) thread.scrollTop += thread.scrollHeight - before;
}

function sayInFrame(frame, state, text, again = null) {
  const said = document.createElement(again ? "button" : "span");
  if (again) said.type = "button";
  said.className = "pic-said";
  said.innerHTML = `${IC_PICTURE}<span class="up"></span>`;
  said.querySelector("span").textContent = text;
  if (again) said.onclick = (event) => { event.stopPropagation(); again(); };
  keepPlace(frame, () => { frame.dataset.state = state; frame.replaceChildren(said); });
}

function pictureFrame(seatId, one, alt) {
  const frame = document.createElement("div");
  frame.className = "pic";
  if (one.gone || !one.id) {
    sayInFrame(frame, "gone", t(GONE_SAID[one.gone] || GONE_SAID.missing));
    return frame;
  }
  sizeFrame(frame, one.w, one.h);
  const bring = async () => {
    frame.dataset.state = "coming";
    frame.setAttribute("aria-busy", "true");
    frame.replaceChildren();
    const said = await pictures.get(seatId, one.id, one.mime);
    frame.removeAttribute("aria-busy");
    if (said.failed) return sayInFrame(frame, "failed", t("the picture did not come · try again"), bring);
    if (said.gone) return sayInFrame(frame, "gone", t(GONE_SAID[said.gone] || GONE_SAID.missing));
    const img = opensLarge(document.createElement("img"));
    img.alt = alt;
    img.onload = () => keepPlace(frame, () => { if (!one.w) sizeFrame(frame, img.naturalWidth, img.naturalHeight); frame.dataset.state = "here"; });
    img.onerror = () => sayInFrame(frame, "gone", t(GONE_SAID.sealed));
    img.src = said.url;
    frame.replaceChildren(img);
    trimPicturesSoon();
  };
  frame.dataset.state = "coming";
  whenNear.set(frame, bring);
  if (nearby) nearby.observe(frame);
  else bring();
  return frame;
}

function bringFailedPictures() {
  for (const frame of document.querySelectorAll('#thread .pic[data-state="failed"]')) whenNear.get(frame)?.();
}

function pageSourceOf(seatId, blobId) {
  const key = `${seatId}/${blobId}`;
  if (pageSources.has(key)) return pageSources.get(key);
  const job = device.getBlob(seatId, blobId).then((bytes) => (bytes ? new TextDecoder().decode(bytes) : "")).catch(() => "");
  pageSources.set(key, job);
  while (pageSources.size > PAGE_SOURCES_KEPT) pageSources.delete(pageSources.keys().next().value);
  job.then((html) => { if (!html) pageSources.delete(key); });
  return job;
}

function grewTooOften(frame, now) {
  const steps = (pageGrowth.get(frame) || []).filter((at) => now - at < GROWTH_WINDOW_MS);
  steps.push(now);
  pageGrowth.set(frame, steps);
  return steps.length > GROWTH_STEPS;
}

function fitPageFrame(frame, reported) {
  const fitted = fitHeightOf(reported);
  if (!fitted || frame.dataset.fit !== "1") return;
  const was = parseFloat(frame.style.height) || 0;
  if (fitted > was && grewTooOften(frame, Date.now())) { frame.dataset.fit = "held"; return; }
  frame.style.height = `${fitted}px`;
}

const PAGE_MESSAGES = new Set([PAGE_READY_MESSAGE, PAGE_SHOWN_MESSAGE, PAGE_HEIGHT_MESSAGE]);

function heardPage(event) {
  const kind = event.data?.type;
  if (!PAGE_MESSAGES.has(kind)) return;
  for (const [frame, held] of [...pageFrames]) {
    if (!frame.isConnected) { pageFrames.delete(frame); continue; }
    if (!event.source || frame.contentWindow !== event.source) continue;
    clearTimeout(held.waiting);
    if (kind === PAGE_READY_MESSAGE) event.source.postMessage({ type: PAGE_SOURCE_MESSAGE, html: held.html }, "*");
    if (kind === PAGE_HEIGHT_MESSAGE) fitPageFrame(frame, event.data.height);
    return;
  }
}

window.addEventListener("message", heardPage);

function pageNoteInto(box, text, again = null) {
  const note = document.createElement("div");
  note.className = "pagewhy";
  note.textContent = text;
  if (again) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = t("show again");
    button.onclick = again;
    note.appendChild(button);
  }
  box.replaceChildren(note);
}

async function pageInto(box, { seat, blob, title, height = 0, fit = true, still = () => true }) {
  pageNoteInto(box, t("drawing the page…"));
  const html = await pageSourceOf(seat, blob);
  if (!still()) return;
  if (!html) return pageNoteInto(box, t("a page this device cannot open"));
  pageFrameInto(box, { html, title, height, fit });
}

function pageFrameInto(box, { html, title, height = 0, fit = true }) {
  const frame = document.createElement("iframe");
  frame.className = "pageframe";
  frame.title = title;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("csp", PAGE_POLICY);
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("allow", "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'");
  frame.dataset.fit = fit ? "1" : "";
  if (fit) frame.style.height = `${pageHeightOf(height)}px`;
  const held = { html: dressPage(html, { report: fit }), waiting: 0 };
  const left = () => {
    if (pageFrames.get(frame) !== held) return;
    pageFrames.delete(frame);
    pageNoteInto(box, t("the page tried to open another address and was closed"), () => pageFrameInto(box, { html, title, height, fit }));
  };
  frame.addEventListener("load", () => {
    if (pageFrames.get(frame) !== held) return;
    clearTimeout(held.waiting);
    held.waiting = setTimeout(left, PAGE_ANSWER_MS);
    try { frame.contentWindow?.postMessage({ type: PAGE_PING_MESSAGE }, "*"); } catch {}
  });
  pageFrames.set(frame, held);
  frame.src = PAGE_HOST;
  box.replaceChildren(frame);
}

function pageBubble(div, v, row) {
  div.className = "pagebub";
  const title = pageTitleOf(v.title);
  const stage = document.createElement("div");
  stage.className = "pagestage";
  const foot = document.createElement("div");
  foot.className = "pagefoot";
  foot.appendChild(whoLine(title, saidAt(row)));
  div.append(stage, foot);
  if (!v.blob) {
    pageNoteInto(stage, v.gone === "big" ? t("this page is too big for the phone; open it on the computer") : t("the page was no longer on the computer"));
    return div;
  }
  const grow = document.createElement("button");
  grow.type = "button";
  grow.className = "grow";
  grow.textContent = t("full screen");
  grow.onclick = () => openRenderedPage({ screen: "render", seat: shown, blob: v.blob, title });
  foot.appendChild(grow);
  const seat = shown;
  pageInto(stage, { seat, blob: v.blob, title, height: v.height, fit: true, still: () => div.isConnected || shown === seat });
  return div;
}

const wordsSaid = (text) => splitAttached(withoutShots(text)).text;
const sameText = (a, b) => String(a || "").trim().replace(/\s+/g, " ") === String(b || "").trim().replace(/\s+/g, " ");
const withoutShots = (text) => String(text || "").replace(/(?:(?:^|\s+)(?:\/\S+celular-\d+(?:-\d+)?\.\w+|\[Image #\d+\]))+$/, "");
const typedIn = (v) => (v.pictures?.length ? withoutShots(v.text).replace(/\[Image #(\d+)\]/g, (_, n) => t("(picture {n})", { n })) : v.from ? String(v.text || "") : slackWords(v.text));
const picturesOf = (intent) => [...(Array.isArray(intent?.images) ? intent.images : []), ...(intent?.image?.id ? [intent.image] : [])].filter((one) => one?.id);

function rowsOf(held) {
  const intents = (held?.intents || []).map((one) => ({ ...one, lane: "intents" }));
  const askedBy = new Map(intents.map((one) => [one.n, one.intent]));
  const events = (held?.events || []).map((one) => ({ ...one, value: leftFilesBehind(one.value, askedBy.get(one.value?.n)), lane: "events" }));
  const done = new Set(events.filter((one) => one.value?.type === "intent-done").map((one) => one.value.n));
  const echoes = events.filter((one) => one.value?.type === "user" && !one.value.from);
  const landed = new Set();
  const taken = new Set();
  const refused = new Set(events.filter((one) => one.value?.type === "intent-done" && one.value.ok === false).map((one) => one.value.n));
  for (const intent of [...intents.filter((one) => !refused.has(one.n)), ...intents.filter((one) => refused.has(one.n))]) {
    if (intent.intent?.type !== "say") continue;
    const echoed = echoes.find((one) => !taken.has(one) && one.at >= (intent.at || 0) - 2000 && sameText(wordsSaid(one.value.text), wordsSaid(intent.intent.text)) && (!filesOf(intent.intent).length || wordsSaid(one.value.text) !== withoutShots(one.value.text)));
    if (!echoed) continue;
    taken.add(echoed);
    echoed.said = intent.mine ? "here" : "other";
    echoed.echoOf = intent.n;
    echoed.pictures = picturesOf(intent.intent);
    echoed.files = filesOf(intent.intent);
    if (intent.intent.call) echoed.inCall = intent.intent.call;
    landed.add(`${intent.by}:${intent.seq}`);
  }
  return [...events, ...intents.map((one) => ({ ...one, landed: landed.has(`${one.by}:${one.seq}`), done: done.has(one.n) }))].sort((a, b) => (a.at || 0) - (b.at || 0));
}

function patch(box, nodes, render, update, fresh = false) {
  const keep = new Set(nodes.map((one) => one.key));
  for (const el of [...box.children]) if (!keep.has(el.dataset.key)) el.remove();
  const present = keyed(box);
  let cursor = null;
  for (const node of nodes) {
    let el = present.get(node.key);
    if (!el) {
      el = render(node);
      el.dataset.key = node.key;
      if (fresh) el.classList.add("fresh");
    }
    update(el, node);
    if (cursor ? cursor.nextSibling !== el : box.firstChild !== el) box.insertBefore(el, cursor ? cursor.nextSibling : box.firstChild);
    cursor = el;
  }
}

function tellSeen(seat, held) {
  if (document.hidden || !seat?.online || seat.closedAt || seat.person !== device.person) return;
  const at = Date.parse(held?.events.findLast((one) => one.value?.type === "result")?.value.ts) || 0;
  if (at <= (seenTold.get(seat.id) || 0) || Date.now() - at > SEEN_TOLD_MS) return;
  seenTold.set(seat.id, at);
  device.ask(seat.runner, "seen", { seat: seat.id, at }).catch(() => { if (seenTold.get(seat.id) === at) seenTold.delete(seat.id); });
}

function keepTheFirstWords(thread, nodes) {
  const key = keyOfTheFirstWords(nodes);
  const words = key && keyed(thread).get(BORN_KEY);
  if (words) words.dataset.key = key;
}

function paintThread() {
  if (!shown) return;
  const being = shown === BEING_BORN;
  const held = device.replica.get(shown);
  const whole = device.threadOf(shown);
  const seat = seatShown();
  const thread = $("thread");
  const unborn = being && !!born?.failed;
  const stuck = !being && !!seat && !!summaryOf(seat, held).stuck;
  const working = (being && !unborn) || stuck || (!!seat && !seat.closedAt && seat.online && stateOf(seat, held) === "working");
  liveWaits = net.lost ? (navigator.onLine ? "waiting for the connection" : "waiting for the internet") : stuck ? "waiting for the computer" : "";
  const calm = cellOn();
  const nodes = threadNodes(withUnsent(withBorn(rowsOf(whole), being || born?.seat === shown ? born : null), [...unsent.of(shown), ...(goingOut.get(shown) || [])]), { gapBefore: !!whole?.gapBefore, more: !!whole?.more, working, ends: calm });
  if (being && born?.slow) nodes.push({ key: "slow", kind: "slow" });
  if (unborn) nodes.push({ key: "unborn", kind: "unborn", trouble: born.failed });
  keepTheFirstWords(thread, nodes);
  if (calm) patch(thread, talkNodes(nodes, { sideOf }), renderTalk, updateTalk, settled === shown);
  else patch(thread, nodes, renderNode, updateNode, settled === shown);
  settled = shown;
  if (stick) thread.scrollTop = thread.scrollHeight;
  paintToBottom();
  $("stop").classList.toggle("on", working && !being && !stuck);
  $("seatScreen").classList.toggle("unborn", unborn);
  paintHint(nodes.at(-1)?.limit);
  const on = runsOn(held);
  const above = seat && device.replica.get(parentOf(seat, held))?.title;
  const kids = calm ? kidsOf(shown) : [];
  paintBoardDoor();
  const under = being ? t(WHERE[born?.where === "cloud" ? "pod" : "mac"]) : kids.some((one) => one.state === "needs") ? kidsWaiting(kids) : [above ? t("in {title}", { title: above }) : "", seat?.closedAt ? t("closed") : seat?.online ? "" : t("away"), on.model ? shortModel(on.model) : t(WHERE[seat?.runnerKind] || "computer"), sentence(on.effort)].filter(Boolean).join(" · ");
  sayUnder($("seatMeta"), calm && net.says ? t(net.says) : stuck ? t("your computer does not answer") : under);
  const last = held?.events.at(-1)?.seq || 0;
  if (last && (seen[shown] || 0) < last) { seen[shown] = last; try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch {} }
  tellSeen(seat, held);
  paintPills();
  followBoard(held);
  if ($("boardScreen").classList.contains("on")) paintBoard();
  if ($("about").classList.contains("on") && !$("peek").classList.contains("on")) paintAbout();
  bringEarlier();
}

const EARLIER_AGAIN_MS = 5000;
let bringing = false;

const nearTheTop = (thread) => thread.clientHeight > 0 && thread.scrollTop < thread.clientHeight;

function paintAbove() {
  const thread = $("thread");
  const before = thread.scrollHeight;
  const { scrollTop } = thread;
  settled = "";
  paintThread();
  const grew = thread.scrollHeight - before;
  const kept = scrolled.get(shown);
  if (kept) kept.top += grew;
  if (!stick) thread.scrollTop = scrollTop + grew;
}

async function bringEarlier() {
  const id = shown;
  if (!id || bringing || document.hidden || !device.hasEarlier(id) || !nearTheTop($("thread"))) return;
  bringing = true;
  try {
    await device.readEarlier(id);
    if (shown === id) paintAbove();
  } catch { await new Promise((wake) => { setTimeout(wake, EARLIER_AGAIN_MS); }); }
  bringing = false;
  bringEarlier();
}

const inSeat = (key) => `${shown}/${key}`;

function paintBoardDoor() {
  const board = boards.get(shown);
  $("seatBoard").hidden = !itemsOf(board).length;
  $("seatBoard").classList.toggle("asks", asksOf(board) > 0);
}

function updateNode(el, node) {
  el.classList.toggle("away", !!node.fold && !openFolds.has(inSeat(node.fold)));
  if (node.kind === "steps") return updateSteps(el, node);
  if (node.kind === "limit") return fillLimit(el, node);
  if (node.kind === "failed") return void el.classList.toggle("past", !node.last);
  if (node.kind === "live") { liveSince = node.from; return tickLive(el); }
  if (node.kind === "fold") {
    const open = openFolds.has(inSeat(node.key));
    el.classList.toggle("open", open);
    el.setAttribute("aria-expanded", String(open));
    return;
  }
  if (node.kind === "lost") return void (el.textContent = node.n > 1 ? t("{n} pictures of this turn are no longer on the computer", { n: node.n }) : t(GONE_SAID[node.why] || GONE_SAID.missing));
  if (node.kind !== "row") return;
  const { row } = node;
  if (row.lane === "intents") return markMine(el, node);
  if (row.value?.type === "question") return void el.classList.toggle("closed", node.closed);
  if (row.value?.type === "buzz") return paintQuick(el, row);
  if (row.value?.type === "call") return fillCall(el, node);
  if (row.value?.type !== "assistant") return;
  el.classList.toggle("final", !!node.ending);
  el.classList.toggle("part", !!node.fold);
  if (node.ending) el.querySelector(".foot .said-at").textContent = [clock(saidAt(row)), node.ending.cost ? `$${node.ending.cost.toFixed(2)}` : ""].filter(Boolean).join(" · ");
}

function tickLive(box) {
  const face = box.querySelector(":is(.live, .work.on) .for") || (box.matches(".live, .work.on") ? box.querySelector(".for") : null);
  box.querySelector(":scope > .mark, .work.on > .mark")?.classList.toggle("stuck", !!liveWaits);
  const said = face && (liveWaits ? t(liveWaits) : liveSince ? t("working for {d}", { d: spell(Date.now() - liveSince) }) : t("working"));
  if (face && face.textContent !== said) face.textContent = said;
}

function markNet(el, state, { told = false } = {}) {
  const bubble = el.querySelector(":scope > .bub.me");
  if (!bubble) return;
  const mark = bubble.querySelector(":scope > .net-mark");
  bubble.classList.toggle("net-held", !!state);
  if (!state) return void mark?.remove();
  const one = mark || Object.assign(document.createElement("span"), { className: "net-mark", innerHTML: '<i></i><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.4 4.2 7.6 8.2 2.8"/></svg>' });
  one.dataset.net = state;
  one.classList.toggle("told", told);
  one.setAttribute("role", "img");
  one.setAttribute("aria-label", raised(t(state === "went" ? "sent" : "goes out when the internet is back")));
  if (!mark) bubble.append(one);
}

function markMine(el, { row, refused }) {
  const going = !!row.unsent?.going;
  const lost = (!!row.unsent && !going) || refused !== undefined || (!!row.born && !!born?.failed);
  const waits = cellOn() && !!row.unsent?.waits;
  el.classList.toggle("waiting", !waits && (!row.done || going || (!!row.unsent && unsent.trying(row.unsent.id))));
  el.classList.toggle("lost", lost && !waits);
  markNet(el, waits ? "waits" : wentOut.has(`${shown}/${row.n}`) ? "went" : "");
  if (waits || going) return;
  if (row.unsent || refused !== undefined) lostLine(el, row, row.unsent ? row.unsent.error : refused);
}

setInterval(() => {
  if (!shown || document.visibilityState !== "visible") return;
  tickLive($("thread"));
  const card = $("thread").querySelector(":scope > .limitcard");
  if (card) tickLimit(card);
}, 1000);
setInterval(() => { if (shown || document.visibilityState !== "visible") return; if (!renewal.settle()) askPaint({ fleet: true }); }, 20000);

function paintToBottom() {
  const thread = $("thread");
  $("toBottom").classList.toggle("on", thread.scrollHeight - thread.scrollTop - thread.clientHeight > 220);
}

let handOnThread = 0;
const handOn = (ms) => { handOnThread = Date.now() + ms; };

function followScroll() {
  const thread = $("thread");
  paintToBottom();
  bringEarlier();
  if (place.moved()) return;
  place.scrolled(shown);
  if (Date.now() > handOnThread) { if (stick) toTheEnd(); return; }
  stick = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
}

const stepName = (one) => (one.name === "TodoWrite" ? t("updated the plan") : one.target || plainTool(one.name));

function stepsLine(node) {
  const last = node.items.at(-1);
  if (node.live) return stepName(last);
  if (node.items.length === 1) return stepName(last);
  const counts = countSteps(node.items);
  const said = counts.slice(0, STEP_KINDS_SAID).map(({ kind, n }) => t(STEP_WORDS[kind][n === 1 ? 0 : 1], { n }));
  const rest = counts.slice(STEP_KINDS_SAID).reduce((sum, one) => sum + one.n, 0);
  return rest ? t("{a} and {n} more", { a: said.join(", "), n: rest }) : said.join(", ");
}

function updateSteps(el, node) {
  const mark = `${node.items.length}|${!!node.live}|${language}`;
  if (el.dataset.mark === mark) return;
  el.dataset.mark = mark;
  const kinds = countSteps(node.items);
  const kind = node.live ? kindOfTool(node.items.at(-1).name) : kinds.length === 1 ? kinds[0].kind : "run";
  el.querySelector(".kind").innerHTML = STEP_ICONS[kind];
  const line = el.querySelector(".line");
  line.textContent = stepsLine(node);
  line.classList.toggle("shine", !!node.live);
  line.classList.toggle("up", !node.live && node.items.length > 1);
  el.querySelector(".all").replaceChildren(...node.items.map((one) => {
    const step = document.createElement("div");
    step.innerHTML = `${drawn(STEP_ICONS[kindOfTool(one.name)], 16)}<span></span>`;
    step.querySelector("span").textContent = stepName(one);
    step.title = one.name;
    return step;
  }));
}

function whoLine(text, at) {
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = [text, clock(at)].filter(Boolean).join(" · ");
  return who;
}

function footLine(text, copied) {
  const foot = document.createElement("div");
  foot.className = "foot";
  foot.words = copied;
  const at = document.createElement("span");
  at.className = "said-at";
  at.textContent = text;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "copy";
  copy.setAttribute("aria-label", t("copy the message"));
  copy.innerHTML = IC_COPY;
  copy.onclick = () => copyOut(copied);
  foot.append(at, copy);
  return foot;
}

function opensLarge(img) {
  img.setAttribute("role", "button");
  img.tabIndex = 0;
  img.onclick = () => openViewer(img.src, img.alt);
  img.onkeydown = (event) => { if (event.key === "Enter") openViewer(img.src, img.alt); };
  return img;
}

function openViewer(src, alt) {
  if (!src) return;
  $("viewerImg").src = src;
  $("viewerImg").alt = alt || "";
  $("viewerStage").classList.remove("near");
  $("viewer").classList.add("on");
  $("viewerClose").focus({ preventScroll: true });
}

async function openNamedPicture(seat, one, alt) {
  const said = await pictures.get(seat, one.id, one.mime);
  trimPicturesSoon();
  if (said.url) openViewer(said.url, alt);
  else toast(t(said.failed ? "the picture did not come" : GONE_SAID[said.gone] || GONE_SAID.missing));
}

function closeViewer() {
  $("viewer").classList.remove("on");
}

function picturesInto(div, seatId, list) {
  if (!list.length) return;
  const pics = document.createElement("div");
  pics.className = "pics";
  pics.append(...list.map((one) => pictureFrame(seatId, one, t("picture"))));
  div.appendChild(pics);
}

const sentFilms = new Map();
const localKeys = new WeakMap();
let localFiles = 0;
const localKeyOf = (file) => {
  if (!localKeys.has(file)) localKeys.set(file, `local-${localFiles += 1}`);
  return localKeys.get(file);
};
const films = createFilms({
  urlOf: (blob) => URL.createObjectURL(blob),
  drop: (url) => URL.revokeObjectURL(url),
  inUse: (url) => [...document.querySelectorAll("#thread video")].some((one) => one.src.startsWith(url))
});

const posters = new WeakMap();

function readyPoster(file) {
  if (filePreviewKind(file.name) !== "video") return null;
  if (!posters.has(file)) {
    const held = { job: null, size: null };
    held.job = posterOf(file).then((poster) => (held.size = poster));
    posters.set(file, held);
  }
  return posters.get(file);
}

function rememberFilm(key, file) {
  if (!key || filePreviewKind(file.name) !== "video") return;
  sentFilms.set(key, file);
  while (sentFilms.size > FILES_CEILING) sentFilms.delete(sentFilms.keys().next().value);
}

function filmHere(paper) {
  const file = paper.file || sentFilms.get(paper.key);
  return films.urlOf(paper.path) || films.urlOf(paper.key) || (file ? films.keep(paper.key, file) : "");
}

function filmStill(url) {
  return Object.assign(document.createElement("video"), { muted: true, playsInline: true, preload: "metadata", src: `${url}#t=0.001` });
}

function filmFrame(seatId, paper) {
  const frame = document.createElement("div");
  const poster = paper.poster?.id ? paper.poster : null;
  frame.className = "pic film";
  frame.dataset.state = "here";
  const size = poster || posters.get(paper.file)?.size;
  if (size) sizeFrame(frame, size.w, size.h);
  const button = Object.assign(document.createElement("button"), { type: "button", className: "film-play", innerHTML: `${IC_PLAY}<span></span>` });
  button.setAttribute("aria-label", t("play {name}", { name: paper.name }));
  const says = button.querySelector("span");
  const local = filmHere(paper);
  if (local) {
    const still = filmStill(local);
    still.onloadedmetadata = () => { if (!size) keepPlace(frame, () => sizeFrame(frame, still.videoWidth, still.videoHeight)); };
    frame.append(still);
  } else if (poster) {
    pictures.get(seatId, poster.id, "image/jpeg").then((said) => { if (said.url && !frame.querySelector("video")) frame.prepend(Object.assign(document.createElement("img"), { src: said.url, alt: "" })); });
  } else says.textContent = paper.name;
  const play = (url) => {
    const film = Object.assign(filmStill(url), { muted: false, controls: true, src: url });
    film.setAttribute("aria-label", paper.name);
    film.onloadedmetadata = () => { if (!size) keepPlace(frame, () => sizeFrame(frame, film.videoWidth, film.videoHeight)); };
    film.onerror = () => sayInFrame(frame, "gone", t("this phone does not show this kind of file: open it on the computer"));
    frame.replaceChildren(film);
    film.play().catch(() => {});
  };
  const bring = async () => {
    const here = filmHere(paper);
    if (here) return play(here);
    if (!paper.path) return toast(raised(t("the file is still on its way to the computer")));
    frame.setAttribute("aria-busy", "true");
    button.disabled = true;
    says.textContent = "0%";
    const said = await fileFrom(seatId, paper.path, { still: () => frame.isConnected, onShare: (share) => { says.textContent = `${Math.round(share * 100)}%`; } });
    frame.removeAttribute("aria-busy");
    button.disabled = false;
    if (said.file) return play(films.keep(paper.path, new Blob(said.file.parts, { type: said.file.type.split(";")[0] })));
    const again = () => {
      const next = filmFrame(seatId, paper);
      keepPlace(frame, () => frame.replaceWith(next));
      next.querySelector("button").click();
    };
    sayInFrame(frame, said.again ? "failed" : "gone", said.why, said.again ? again : null);
  };
  button.onclick = bring;
  frame.append(button);
  return frame;
}

function paperChip(seatId, paper) {
  const chip = document.createElement(paper.path ? "button" : "span");
  const [start, end] = cutName(paper.name);
  chip.className = "paper";
  chip.innerHTML = `${IC_PAPER}<b></b><i></i>`;
  chip.querySelector("b").textContent = start;
  chip.querySelector("i").textContent = end;
  if (!paper.path) return chip;
  chip.type = "button";
  chip.setAttribute("aria-label", t("open {name}", { name: paper.name }));
  chip.onclick = () => openFile({ seat: seatId, path: paper.path });
  return chip;
}

function papersInto(div, seatId, list) {
  const isFilm = (paper) => filePreviewKind(paper.name) === "video";
  for (const [className, face, some] of [["pics", filmFrame, list.filter(isFilm)], ["papers", paperChip, list.filter((one) => !isFilm(one))]]) {
    if (!some.length) continue;
    const box = Object.assign(document.createElement("div"), { className });
    box.append(...some.map((one) => face(seatId, one)));
    div.appendChild(box);
  }
}

function myBubble(text, { seat, list = [], from = "", at, files = [], sent = [], arrived = false }) {
  const div = document.createElement("div");
  div.className = "mine";
  const bubble = document.createElement("div");
  bubble.className = "bub me";
  const { quote, text: written } = splitQuote(text);
  const { text: said, papers } = splitAttached(written);
  if (quote) bubble.append(Object.assign(document.createElement("blockquote"), { textContent: quote }));
  bubble.append(said);
  papersInto(bubble, seat, [...papersOf(papers, sent, { arrived }), ...files.map((file) => ({ name: file.name, file, key: localKeyOf(file) }))]);
  picturesInto(bubble, seat, list);
  div.append(bubble, footLine([from, clock(at)].filter(Boolean).join(" · "), said || quote));
  return div;
}

function bornBubble({ at }) {
  const div = myBubble(born.text, { at, files: born.files });
  thumbsInto(div.querySelector(".bub"), born.pictures);
  return div;
}

function toggleIn(open, key) {
  stick = false;
  if (!open.delete(key)) open.add(key);
}

function stepsBlock(node) {
  const div = document.createElement("div");
  const opened = openSteps.has(inSeat(node.key));
  div.className = `steps ${opened ? "open" : ""}`;
  div.innerHTML = `<button type="button" aria-expanded="${opened}"><svg class="kind" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"></svg><span class="line up"></span><span class="chev">${IC_NEXT}</span></button><div class="all"></div>`;
  const button = div.querySelector("button");
  button.onclick = () => {
    toggleIn(openSteps, inSeat(node.key));
    const open = openSteps.has(inSeat(node.key));
    div.classList.toggle("open", open);
    button.setAttribute("aria-expanded", String(open));
  };
  return div;
}

function foldLine(node) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "fold";
  button.innerHTML = `<span class="up"></span>${IC_NEXT}`;
  button.querySelector("span").textContent = node.ms >= 1000 ? t("worked for {d}", { d: spell(node.ms) }) : t("what it did");
  button.onclick = () => { toggleIn(openFolds, inSeat(node.key)); paintThread(); };
  return button;
}

function dressMarkdown(div, { file = null } = {}) {
  for (const path of div.querySelectorAll("code.md-pathish")) { path.setAttribute("role", "link"); path.tabIndex = 0; }
  div.addEventListener("keydown", (event) => { if (event.key === "Enter" && event.target.matches?.("code.md-pathish")) event.target.click(); });
  div.addEventListener("click", (event) => {
    const on = (selector) => event.target.closest?.(selector);
    const copy = on(".md-copy");
    if (copy) return void copyOut(copy.closest(".md-codebox")?.querySelector("pre")?.textContent || "", copy);
    const table = on(".md-table-copy");
    if (table) return void copyOut([...table.closest(".md-table").querySelectorAll("tr")].map((row) => [...row.children].map((cell) => cell.textContent.trim()).join("\t")).join("\n"), table);
    const wrap = on(".md-wrap");
    if (wrap) {
      const box = wrap.closest(".md-codebox");
      const next = box.dataset.wrap !== "true";
      box.dataset.wrap = String(next);
      wrap.setAttribute("aria-pressed", String(next));
      return;
    }
    const seat = file?.seat || shown;
    const link = on("a[href='#']");
    const path = on("a") ? null : on("code.md-pathish");
    if (path) {
      const asked = fileAsked(path.dataset.path);
      openFile({ seat, line: asked.line, path: file && /^\.{1,2}\//.test(asked.path) ? pathBeside(file.path, asked.path) : asked.path });
      return;
    }
    if (!link) return;
    event.preventDefault();
    if (link.matches(".md-seat") && seatNamed(link.dataset.seat)) openSeat(seatNamed(link.dataset.seat));
    else if (link.matches(".md-shot") && link.closest(".said")?.pictures?.has(link.dataset.path)) openNamedPicture(shown, link.closest(".said").pictures.get(link.dataset.path), link.textContent);
    else if (link.matches(".md-file, .md-shot")) {
      const asked = fileAsked(link.dataset.path);
      openFile({ seat, line: asked.line, path: file ? pathBeside(file.path, asked.path) : asked.path });
    } else toast(t("that opens on the computer"));
  });
}

const BLOCKS_OF_TEXT = "p, li, h1, h2, h3, h4, h5, h6, blockquote";

function blockNaming(body, path) {
  if (!path) return null;
  const link = [...body.querySelectorAll("[data-path]")].find((one) => fileAsked(one.dataset.path).path === path);
  if (link) return link.closest(".md-table, .md-codebox") || link.closest(BLOCKS_OF_TEXT);
  const name = fileNameOf(path);
  const naming = [...body.querySelectorAll(BLOCKS_OF_TEXT)].filter((one) => one.textContent.includes(name));
  return naming.find((one) => !naming.some((other) => other !== one && one.contains(other))) || null;
}

function picturesUnder(block, seatId, list) {
  const inside = block.matches("li");
  const pics = document.createElement("div");
  pics.className = "pics";
  pics.append(...list.map((one) => pictureFrame(seatId, one, fileNameOf(one.path))));
  if (inside) block.insertBefore(pics, block.querySelector(":scope > ul, :scope > ol"));
  else block.after(pics);
}

function placePictures(body, seatId, list) {
  const named = new Map();
  const left = [];
  for (const one of list) {
    const spots = [...body.querySelectorAll("a.md-show")].filter((link) => link.dataset.path === one.path && !link.closest("table"));
    for (const link of spots) link.replaceWith(pictureFrame(seatId, one, link.textContent.trim() || fileNameOf(one.path)));
    if (spots.length) continue;
    const block = blockNaming(body, one.path);
    if (block) named.set(block, [...(named.get(block) || []), one]);
    else left.push(one);
  }
  for (const [block, ones] of named) picturesUnder(block, seatId, ones);
  return left;
}

function questionCard(v) {
  const card = document.createElement("div");
  card.className = "qcard";
  const questions = v.questions || [];
  const picked = questions.map(() => new Set());
  const straight = questions.length === 1 && !questions[0].multiSelect;
  const send = document.createElement("button");
  send.type = "button";
  send.className = "btn up";
  send.textContent = t("send the answers");
  send.disabled = true;
  const answer = async () => {
    const answers = answersOf(questions, picked);
    if (!answers || card.classList.contains("sent")) return;
    tap();
    card.classList.add("sent");
    send.disabled = true;
    try { await device.intend(shown, { type: "answer", id: v.id, answers }); stick = true; paintThread(); }
    catch (wrong) { card.classList.remove("sent"); send.disabled = false; sayWrong(wrong); }
  };
  questions.forEach((q, at) => {
    const box = document.createElement("div");
    box.className = "q";
    box.innerHTML = `<div class="qt"></div>${q.multiSelect ? '<div class="many up"></div>' : ""}<div class="opts"></div>`;
    const { ask, why } = cellOn() ? splitAsk(q.question) : { ask: q.question, why: "" };
    box.querySelector(".qt").textContent = ask;
    if (why) box.querySelector(".qt").after(Object.assign(document.createElement("p"), { className: "why", textContent: why }));
    if (q.multiSelect) box.querySelector(".many").textContent = t("you can pick more than one");
    const options = box.querySelector(".opts");
    options.setAttribute("role", q.multiSelect ? "group" : "radiogroup");
    options.setAttribute("aria-label", q.question);
    const advised = (o) => withoutAdvice(o.label) !== o.label;
    const offered = cellOn() && !q.multiSelect ? [...(q.options || [])].sort((a, b) => advised(b) - advised(a)) : q.options || [];
    options.classList.toggle("short", straight && !!choicesOf(v).picks.length && offered.every((o) => !o.description));
    for (const o of offered) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "opt";
      b.setAttribute("role", q.multiSelect ? "checkbox" : "radio");
      b.setAttribute("aria-checked", "false");
      b.innerHTML = `<span class="pick">${IC_CHECK}</span><span><span class="lbl"></span></span><small></small>`;
      b.querySelector(".lbl").textContent = withoutAdvice(o.label);
      if (advised(o)) b.classList.add("advised");
      if (advised(o)) b.querySelector(".lbl").parentElement.appendChild(Object.assign(document.createElement("span"), { className: "tag", textContent: t("recommended") }));
      b.querySelector("small").textContent = o.description || "";
      b.onclick = () => {
        if (card.classList.contains("sent")) return;
        if (!q.multiSelect) picked[at].clear();
        if (!picked[at].delete(o.label)) picked[at].add(o.label);
        for (const other of options.children) {
          const on = picked[at].has(other.dataset.label);
          other.classList.toggle("picked", on);
          other.setAttribute("aria-checked", String(on));
        }
        send.disabled = !answersOf(questions, picked);
        if (straight) answer();
      };
      b.dataset.label = o.label;
      options.appendChild(b);
    }
    card.appendChild(box);
  });
  if (!straight) { send.onclick = answer; card.appendChild(send); }
  card.appendChild(Object.assign(document.createElement("div"), { className: "other up", textContent: t("another answer: write it below") }));
  return card;
}

function askCard(v) {
  const card = questionCard(v);
  card.classList.add("ask");
  card.prepend(Object.assign(document.createElement("small"), { className: "up", textContent: t("I need a decision") }));
  return card;
}

function peerLine(v, at) {
  const kid = device.seats.has(v.from);
  const el = document.createElement(kid ? "button" : "div");
  if (kid) el.type = "button";
  el.className = "peer";
  const title = device.replica.get(v.from)?.title || v.from;
  el.innerHTML = `<b></b><span></span><i></i>`;
  el.querySelector("b").textContent = title;
  el.querySelector("span").textContent = withoutPreamble(v.text).split("\n").find(Boolean) || "";
  el.querySelector("i").textContent = clock(at);
  if (kid) el.onclick = () => { tap(); openSeat(v.from); };
  return el;
}

const OUTSIDE = /^([a-z0-9][a-z0-9-]{0,40})\/([A-Za-z0-9._-]{1,80})$/;

const ABOUT_ONE = /^\[connection (open|refused|closed)\]/;
const SAID_TO_ME = new Set(["assistant", "buzz", "call", "question", "page"]);

const ABOUT_CONNECTION = { open: "{who} accepted, the chats are connected", refused: "{who} did not accept the connection", closed: "the connection with {who} is over" };

const spelled = (slug) => slug.split(/[-_.]+/).filter(Boolean).map((one, i) => (i ? one : one.charAt(0).toUpperCase() + one.slice(1))).join(" ");

function personBubble(v, at) {
  const [, dev, chat] = OUTSIDE.exec(v.from);
  const who = dev.split("-").map(spelled).join(" ");
  const about = ABOUT_ONE.exec(String(v.text || ""))?.[1];
  if (about) return noteLine(t(ABOUT_CONNECTION[about], { who }), "quiet");
  const div = document.createElement("div");
  div.className = "them";
  const name = Object.assign(document.createElement("b"), { textContent: `${who} · ${spelled(chat)}` });
  const bubble = Object.assign(document.createElement("div"), { className: "bub", textContent: v.text });
  div.append(name, bubble, footLine(clock(at), v.text));
  return div;
}

const IC_SLACK = '<svg class="slack-i" viewBox="-180 -180 2807.6 2812.5" aria-hidden="true"><g fill-rule="evenodd" clip-rule="evenodd"><path fill="#36c5f0" d="m897.4 0c-135.3.1-244.8 109.9-244.7 245.2-.1 135.3 109.5 245.1 244.8 245.2h244.8v-245.1c.1-135.3-109.5-245.1-244.9-245.3.1 0 .1 0 0 0m0 654h-652.6c-135.3.1-244.9 109.9-244.8 245.2-.2 135.3 109.4 245.1 244.7 245.3h652.7c135.3-.1 244.9-109.9 244.8-245.2.1-135.4-109.5-245.2-244.8-245.3z"/><path fill="#2eb67d" d="m2447.6 899.2c.1-135.3-109.5-245.1-244.8-245.2-135.3.1-244.9 109.9-244.8 245.2v245.3h244.8c135.3-.1 244.9-109.9 244.8-245.3zm-652.7 0v-654c.1-135.2-109.4-245-244.7-245.2-135.3.1-244.9 109.9-244.8 245.2v654c-.2 135.3 109.4 245.1 244.7 245.3 135.3-.1 244.9-109.9 244.8-245.3z"/><path fill="#ecb22e" d="m1550.1 2452.5c135.3-.1 244.9-109.9 244.8-245.2.1-135.3-109.5-245.1-244.8-245.2h-244.8v245.2c-.1 135.2 109.5 245 244.8 245.2zm0-654.1h652.7c135.3-.1 244.9-109.9 244.8-245.2.2-135.3-109.4-245.1-244.7-245.3h-652.7c-135.3.1-244.9 109.9-244.8 245.2-.1 135.4 109.4 245.2 244.7 245.3z"/><path fill="#e01e5a" d="m0 1553.2c-.1 135.3 109.5 245.1 244.8 245.2 135.3-.1 244.9-109.9 244.8-245.2v-245.2h-244.8c-135.3.1-244.9 109.9-244.8 245.2zm652.7 0v654c-.2 135.3 109.4 245.1 244.7 245.3 135.3-.1 244.9-109.9 244.8-245.2v-653.9c.2-135.3-109.4-245.1-244.7-245.3-135.4 0-244.9 109.8-244.8 245.1 0 0 0 .1 0 0"/></g></svg>';

const slackOf = (v) => (v?.type === "user" && !v.from ? readSlackNote(v.text) : null);

function slackBubble(note, at) {
  const div = document.createElement("div");
  div.className = "them slack";
  const name = document.createElement("b");
  name.innerHTML = IC_SLACK;
  name.append([note.who || t("Someone"), note.place].filter(Boolean).join(" · "));
  const words = note.text || note.files.join(", ");
  const bubble = Object.assign(document.createElement("div"), { className: "bub md", innerHTML: renderMarkdown(words) });
  dressMarkdown(bubble);
  div.append(name, bubble, footLine(clock(at), words));
  if (note.link) div.append(Object.assign(document.createElement("a"), { className: "slack-open", href: note.link, target: "_blank", rel: "noopener noreferrer", textContent: t("Open the thread") }));
  return div;
}

function namesOnly(text, shownBelow = []) {
  return shownBelow.reduce((said, { path }) => {
    if (!path) return said;
    const bare = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return said.replace(new RegExp(`(^|[^(/<\\w])${bare}`, "g"), (_, before) => `${before}${path.split("/").pop()}`);
  }, String(text || ""));
}

function noteLine(text, tone = "") {
  return Object.assign(document.createElement("div"), { className: `note up ${tone}`, textContent: text });
}

const limitTurning = new Map();
const LIMIT_TURN_SHOWS_MS = 5000;

function limitCard() {
  const card = Object.assign(document.createElement("section"), { className: "limitcard", innerHTML: `<div class="limitwhen"><b></b><span class="limitleft"></span></div><p></p><div class="limitbar" aria-hidden="true"><i></i></div><button type="button" class="goeson" role="switch"><span></span><i aria-hidden="true"></i></button>` });
  card.querySelector(".goeson").onclick = () => turnGoesOn(card);
  return card;
}

const sayInto = (el, text) => { if (el.textContent !== text) el.textContent = text; };

function fillLimit(card, { limit }) {
  card.limit = limit;
  const seat = device.seats.get(shown);
  if (limitTurning.get(shown)?.on === limit.goesOn) limitTurning.delete(shown);
  const wanted = limitTurning.get(shown)?.on;
  const button = card.querySelector(".goeson");
  button.hidden = limit.late || !seat?.online || !!seat.closedAt;
  button.setAttribute("aria-checked", String(wanted ?? limit.goesOn));
  button.setAttribute("aria-busy", String(wanted !== undefined));
  sayInto(button.firstChild, raised(t("go on by itself")));
  tickLimit(card);
}

function tickLimit(card) {
  const { limit } = card;
  const now = Date.now();
  if (isLate(limit.back, now) !== limit.late) return askPaint({ thread: true });
  const { title, left, text } = limitFace(limit, { say: t, locale: locale(), now });
  sayInto(card.querySelector("b"), title);
  sayInto(card.querySelector(".limitleft"), left);
  card.classList.toggle("nohour", !limit.back);
  sayInto(card.querySelector("p"), text);
  const share = limitShare(limit, now);
  const bar = card.querySelector(".limitbar");
  bar.hidden = share === null;
  const full = share === null ? "" : `${Math.max(2, Math.round(share * 200) / 2)}%`;
  if (bar.dataset.full === full) return;
  bar.dataset.full = full;
  bar.style.setProperty("--full", full);
}

async function turnGoesOn(card) {
  const id = shown;
  if (limitTurning.has(id)) return;
  const on = !card.limit.goesOn;
  const turn = { on };
  limitTurning.set(id, turn);
  tap();
  fillLimit(card, card);
  try {
    const said = await control(id, { op: on ? "planResume" : "cancelResume" }, 15000);
    if (on && !(said.data?.at ?? said.at)) toast(raised(t("the chat did not say when it goes on")));
    else await new Promise((done) => { setTimeout(done, LIMIT_TURN_SHOWS_MS); });
  } catch (wrong) {
    toast(raised(t(/not a control a chat takes/.test(wrong.message) ? "the Hive on the computer is older than this page: update it there to change this" : wrong.message)));
  }
  if (limitTurning.get(id) !== turn) return;
  limitTurning.delete(id);
  if (shown === id) paintThread();
}

function paintHint(limit) {
  const goes = limit?.goesOn && !limit.late;
  const hint = goes ? raised(t("your message goes out {when}", { when: whenBack(limit.back, { say: t, locale: locale(), now: Date.now() }) })) : raised(t($("typed").getAttribute("data-t-placeholder")));
  if ($("typed").placeholder !== hint) $("typed").placeholder = hint;
}

function errorFold(raw) {
  const fold = document.createElement("div");
  fold.className = "errfold";
  fold.innerHTML = `<button type="button" class="errsee" aria-expanded="false"><span></span>${IC_DOWN}</button><div class="errraw" hidden><code></code><button type="button"></button></div>`;
  const [see, box] = fold.children;
  const paint = () => { see.firstChild.textContent = raised(t(box.hidden ? "see the error" : "hide the error")); see.setAttribute("aria-expanded", String(!box.hidden)); };
  box.firstChild.textContent = raw;
  box.lastChild.textContent = raised(t("copy"));
  box.lastChild.onclick = () => copyOut(raw);
  see.onclick = () => { stick = false; box.hidden = !box.hidden; paint(); };
  paint();
  return fold;
}

function troubleBlock({ kind = "", title, text, raw = "", acts = [] }) {
  const box = Object.assign(document.createElement("section"), { className: `trouble ${["asleep", "offline"].includes(kind) ? "off" : ""}` });
  box.setAttribute("role", "status");
  const head = document.createElement("h3");
  head.append(Object.assign(document.createElement("i"), { ariaHidden: "true" }), raised(t(title)));
  box.append(head, Object.assign(document.createElement("p"), { textContent: `${raised(t(text))}.` }));
  if (acts.length) {
    const row = Object.assign(document.createElement("div"), { className: "acts" });
    row.append(...acts.map(([label, run], at) => Object.assign(document.createElement("button"), { type: "button", className: at ? "quiet" : "", textContent: raised(t(label)), onclick: run })));
    box.append(row);
  }
  if (raw) box.append(errorFold(raw));
  return box;
}

function lostLine(el, row, error) {
  const trying = !!row.unsent && unsent.trying(row.unsent.id);
  const why = lostNetwork(error) ? "" : error;
  const mark = `${trying}|${why}|${language}`;
  if (el.dataset.lost === mark) return;
  el.dataset.lost = mark;
  el.querySelector(":scope > .lostline")?.remove();
  const line = Object.assign(document.createElement("div"), { className: "lostline" });
  line.setAttribute("role", "status");
  const said = Object.assign(document.createElement("span"), { textContent: raised(t(trying ? "sending again" : "did not arrive")) });
  const link = (label, run) => Object.assign(document.createElement("button"), { type: "button", textContent: raised(t(label)), onclick: run });
  line.append(Object.assign(document.createElement("i"), { ariaHidden: "true" }), said);
  if (!trying && row.mine) line.append(link("try again", () => (row.unsent ? sendAgain(row.unsent.id) : askAgain(row))));
  if (!trying && row.unsent) line.append(link("edit", () => backToTheBox(row.unsent.id)));
  if (why && !trying) line.append(Object.assign(document.createElement("small"), { textContent: raised(t(why)) }));
  el.append(line);
}

function asideLine(text) {
  const div = Object.assign(document.createElement("div"), { className: "note aside md", innerHTML: renderMarkdown(text) });
  dressMarkdown(div);
  return div;
}

function renderNode(node) {
  if (node.kind === "earlier") return Object.assign(noteLine(""), { role: "status", innerHTML: `<span class="for up shine">${t("loading what came before")}</span>` });
  if (node.kind === "gap") return noteLine(t("the start of this conversation stayed on the computer: only what happened after it arrives here"));
  if (node.kind === "limit") return limitCard();
  if (node.kind === "failed") return troubleBlock({ title: "the answer stopped midway", text: stoppedWhy(node.error), raw: node.error, acts: [["continue", goOn]] });
  if (node.kind === "unborn") return troubleBlock({ ...node.trouble, acts: [["try again", birthAgain], ["edit", editBirth]] });
  if (node.kind === "lost") return noteLine("");
  if (node.kind === "slow") return noteLine(raised(t("the computer is taking its time; the chat shows up in the list when it opens")));
  if (node.kind === "refused") return noteLine(t("the chat did not take it: {e}", { e: node.error }), "bad");
  if (node.kind === "fold") return foldLine(node);
  if (node.kind === "steps") return stepsBlock(node);
  if (node.kind === "live") return Object.assign(document.createElement("div"), { className: "live", innerHTML: `<span class="for up shine">${t("working")}</span>` });
  const { row } = node;
  if (row.locked) return noteLine(t("a message sealed with a key this device does not have"));
  if (row.lane === "intents") {
    const v = row.intent || {};
    if (v.type === "interrupt") return noteLine(`${t("asked it to stop")} · ${clock(row.at)}`);
    if (row.born) return bornBubble(row);
    const text = v.text ?? (v.type === "answer" ? Object.values(v.answers || {}).flat().map(withoutAdvice).join(", ") : JSON.stringify(v));
    if (row.unsent) {
      const div = myBubble(text, { seat: shown, at: row.at, files: filesOf(row.unsent) });
      thumbsInto(div.querySelector(".bub"), row.unsent.pictures);
      return div;
    }
    return myBubble(text, { seat: shown, list: picturesOf(v), at: row.at, sent: filesOf(v) });
  }
  const v = row.value || {};
  const at = saidAt(row);
  if (v.type === "note" && v.subtype === "aside") return asideLine(v.text);
  if (v.type === "note") return noteLine(t(v.text), LOUD_NOTES.has(v.subtype) ? "warn" : ["started", "woke", "slept"].includes(v.subtype) ? "quiet" : "");
  if (v.type === "buzz") return withQuick(noteLine(t("the chat called: {t}", { t: v.text }), "bad"), v);
  if (v.type === "call") return callCard(node);
  if (v.type === "user" && OUTSIDE.test(String(v.from || ""))) return personBubble(v, at);
  if (isWakeUp(v)) return noteLine(t("woke"), "quiet");
  const slack = slackOf(v);
  if (slack) return slackBubble(slack, at);
  if (betweenChats(v)) return peerLine(v, at);
  if (v.type === "user") return myBubble(row.said ? withoutShots(v.text) : typedIn(v), { seat: shown, list: row.pictures?.length ? row.pictures : v.pictures || [], from: v.from, at, sent: row.files, arrived: true });
  if (v.type === "question") return questionCard(v);
  const div = document.createElement("div");
  if (v.type === "shot") {
    div.className = "shotbub";
    div.appendChild(pictureFrame(shown, { ...v, id: v.blob }, v.name || t("picture")));
    return div;
  }
  if (v.type === "page") return pageBubble(div, v, row);
  div.className = "said";
  const body = document.createElement("div");
  body.className = "md";
  if (v.type === "assistant") { body.innerHTML = renderMarkdown(cellOn() ? namesOnly(v.text, v.pictures) : v.text || ""); dressMarkdown(body); }
  else body.textContent = v.text ?? JSON.stringify(v);
  div.append(body);
  if (v.pictures?.length) {
    div.pictures = new Map(v.pictures.map((one) => [one.path, one]));
    const seenAbove = new Set(cellOn() ? [] : device.replica.get(shown)?.events.map((one) => one.value?.type === "shot" && one.value.blob).filter(Boolean));
    const toShow = v.pictures.filter((one) => !seenAbove.has(one.id));
    picturesInto(div, shown, v.type === "assistant" ? placePictures(body, shown, toShow) : toShow);
  }
  div.append(footLine("", v.text || ""));
  return div;
}

function dayName(at) {
  const days = daysSince(at);
  if (days < 1) return t("today");
  if (days === 1) return t("yesterday");
  return new Date(at).toLocaleDateString(locale(), days < 300 ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" });
}

function sideOf({ kind, row, closed }) {
  if (kind === "lost") return "work";
  if (kind !== "row" || row.locked) return "mid";
  if (row.lane === "intents") return row.intent?.type === "interrupt" ? "mid" : "me";
  const v = row.value || {};
  if (v.type === "note") return LOUD_NOTES.has(v.subtype) ? "mid" : "work";
  if (v.type === "user" && OUTSIDE.test(String(v.from || ""))) return ABOUT_ONE.test(String(v.text || "")) ? "mid" : "person";
  if (slackOf(v)) return "person";
  if (v.type === "user") return notMine(v) ? "work" : "me";
  if (v.type === "question" && !closed) return "ask";
  return SAID_TO_ME.has(v.type) ? "chat" : "work";
}

function withQuick(el, v) {
  if (!v.answers?.length) return el;
  const box = Object.assign(document.createElement("div"), { className: "quick" });
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", v.text);
  for (const answer of v.answers) {
    const pick = Object.assign(document.createElement("button"), { type: "button", textContent: answer });
    pick.onclick = () => {
      if (box.hidden) return;
      box.hidden = true;
      stick = true;
      tap();
      sayTo(shown, answer);
    };
    box.append(pick);
  }
  el.insertBefore(box, el.querySelector(":scope > .foot"));
  return el;
}

const spokeAfter = (held, row) => held.intents.some((one) => (one.at || 0) > (row.at || 0) && ["say", "answer"].includes(one.intent?.type)) || held.events.some((one) => one.seq > row.seq && one.value?.type === "user" && !notMine(one.value));

function paintQuick(el, row) {
  const box = el.querySelector(":scope > .quick");
  if (box && !box.hidden) box.hidden = spokeAfter(device.replica.get(shown), row);
}

const CALL_SAID = { waiting: "will call you", off: "call canceled", missed: "called, and you did not pick up", rang: "called you", answered: "called you" };

function callTime(at) {
  const days = daysSince(at);
  if (days === 0) return t("today, {hour}", { hour: clock(at) });
  if (days === -1) return t("tomorrow, {hour}", { hour: clock(at) });
  return `${new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short" })}, ${clock(at)}`;
}

function callCard(node) {
  const card = Object.assign(document.createElement("section"), { className: "callcard", innerHTML: `<header>${IC_CALL}<b></b><span></span></header>` });
  fillCall(card, node);
  return card;
}

function fillCall(card, { row, call }) {
  const v = row.value;
  const { said = [], ended = null } = call || {};
  const face = callFace(v, device.seats.get(shown)?.calls?.[v.id], ended);
  const spoke = said.length > 0 || spokeAfter(device.replica.get(shown), row);
  const mark = JSON.stringify([face, said, spoke, ended]);
  if (card.dataset.mark === mark) return;
  card.dataset.mark = mark;
  card.dataset.face = face;
  sayInto(card.querySelector("b"), raised(t(CALL_SAID[face])));
  const when = v.at || saidAt(row);
  sayInto(card.querySelector("header span"), face === "answered" ? `${clock(when)} · ${spokenFor(ended.seconds)}` : v.at ? callTime(when) : clock(when));
  const line = (label, text) => {
    const p = document.createElement("p");
    if (label) p.append(Object.assign(document.createElement("small"), { textContent: raised(t(label)) }));
    p.append(text);
    return p;
  };
  const parts = [line(said.length ? "it said" : "", v.text), ...(said.length ? [line("you said", said.join("\n"))] : [])];
  card.replaceChildren(card.querySelector("header"), ...parts);
  if (face === "waiting") card.append(takeCallOff(v.id));
  else if (face !== "off" && !spoke) withQuick(card, v);
}

function takeCallOff(id) {
  const off = Object.assign(document.createElement("button"), { type: "button", className: "calloff", textContent: t("Cancel the call") });
  off.onclick = async () => {
    off.disabled = true;
    tap();
    try { await device.takeCallOff(shown, id); } catch (wrong) {
      off.disabled = false;
      toast(raised(t("the call was not canceled: {e}", { e: wrong.message })));
    }
  };
  return off;
}

function workingLine() {
  return Object.assign(document.createElement("div"), { className: "work on", innerHTML: '<i class="mark st-working"></i><span class="for up"></span>' });
}

function askedLine(node) {
  const div = document.createElement("div");
  div.className = "said";
  const body = document.createElement("div");
  body.className = "md";
  const asked = node.row.value.questions || [];
  body.append(...asked.map((one) => Object.assign(document.createElement("p"), { textContent: one.question })));
  div.append(body, footLine("", asked.map((one) => one.question).join("\n")));
  return div;
}

function renderTalk(node) {
  if (node.kind === "day") return Object.assign(document.createElement("div"), { className: "day up", textContent: dayName(node.at) });
  if (node.kind === "work") return workingLine();
  if (node.kind === "answer") return myBubble(node.text.split(", ").map(withoutAdvice).join(", "), { seat: shown, at: saidAt(node.row) });
  const v = node.kind === "row" && node.row.lane === "events" && !node.row.locked ? node.row.value || {} : {};
  if (v.type === "question") return node.closed ? askedLine(node) : askCard(v);
  if (v.type === "buzz") return withQuick(renderNode({ ...node, row: { ...node.row, value: { ...v, type: "said" } } }), v);
  return renderNode(node);
}

function updateTalk(el, node) {
  if (el.classList.contains("mine")) markInto(el, node);
  el.classList.toggle("near", !!node.near);
  if (node.kind === "work") { liveSince = node.from; return void tickLive(el); }
  if (node.kind === "limit") return void fillLimit(el, node);
  if (node.kind === "failed") return void el.classList.toggle("past", !node.last);
  if (node.kind === "row" && node.row.lane === "intents") markMine(el, node);
  else if (node.row?.echoOf) markNet(el, wentOut.has(`${shown}/${node.row.echoOf}`) ? "went" : "", { told: true });
  if (el.classList.contains("callcard")) return fillCall(el, node);
  if (!el.classList.contains("said")) return;
  if (node.row) paintQuick(el, node.row);
  el.classList.toggle("latest", !!node.latest);
  const foot = el.querySelector(":scope > .foot");
  const hour = [node.edited ? t("edited") : "", clock(saidAt(node.row))].filter(Boolean).join(" ");
  if (foot.querySelector(".said-at").textContent !== hour) foot.querySelector(".said-at").textContent = hour;
}

const boards = new Map();
const boardAsks = new Map();
const openAsks = new Set();
const BOARD_EVERY_MS = 2500;
const BOARD_OFF_EVERY_MS = 60000;
const BOARD_WAIT_MS = 8000;
const UNDO_MS = 8000;
const GROUP_SAYS = { hot: "waiting for you", run: "being done", queue: "in line", done: "finished" };
let boardAt = "";
let tookOff = null;

const hexOf = (kind) => `<i class="hexm" data-kind="${kind}"><svg viewBox="0 0 20 23" aria-hidden="true"><path class="f" d="M10 1.5 18.5 6.4V16.6L10 21.5 1.5 16.6V6.4Z"/><path class="a" pathLength="100" d="M10 1.5 18.5 6.4V16.6L10 21.5 1.5 16.6V6.4Z"/><path class="k" d="M6.2 11.8 9 14.4 14 8.8"/></svg></i>`;

function takeBoard(id, said) {
  if (!said?.board) return false;
  boards.set(id, said.board);
  if (shown !== id) return true;
  paintThread();
  return true;
}

function followBoard(held) {
  const now = `${shown}/${held?.lastSeq || 0}`;
  if (!cellOn() || boardAt === now) return;
  if (!boardAt.startsWith(`${shown}/`)) boardAsks.delete(shown);
  boardAt = now;
  pullBoard(shown);
}

function pullBoard(id) {
  const seat = device.seats.get(id);
  if (!seat?.online || seat.closedAt || !seat.runner) return;
  const job = boardAsks.get(id) || { at: 0, timer: 0, none: false };
  boardAsks.set(id, job);
  if (job.timer) return;
  job.timer = setTimeout(async () => {
    try {
      const said = await device.ask(seat.runner, "board", { seat: id }, { timeoutMs: BOARD_WAIT_MS });
      job.none = !said?.board?.on;
      takeBoard(id, said);
    } catch {} finally {
      job.at = Date.now();
      job.timer = 0;
    }
  }, Math.max(0, job.at + (job.none ? BOARD_OFF_EVERY_MS : BOARD_EVERY_MS) - Date.now()));
}

async function changeBoard(act, item, chat = "") {
  const id = shown;
  try {
    if (takeBoard(id, await device.ask(device.seats.get(id)?.runner, "board", { seat: id, act, id: item.id, chat }, { timeoutMs: BOARD_WAIT_MS }))) return true;
  } catch {}
  toast(raised(t("the board did not take it. Try again")));
  return false;
}

async function tellAbout(item, text) {
  const id = shown;
  tap();
  openAsks.delete(inSeat(`ask-${item.id}`));
  try {
    await device.intend(id, { type: "say", text, about: item.id });
    const board = boards.get(id);
    if (board) takeBoard(id, { board: { ...board, items: board.items.map((one) => (one.id === item.id ? { ...one, state: "doing", note: "", options: [], alone: false } : one)) } });
  } catch (wrong) { toast(wrong.message); }
}

async function takeOff(item) {
  tap();
  if (!(await changeBoard("drop", item))) return;
  const mine = { seat: shown, item };
  tookOff = mine;
  paintBoard();
  setTimeout(() => { if (tookOff !== mine) return; tookOff = null; if (shown) paintBoard(); }, UNDO_MS);
}

function passOn(item) {
  tap();
  const kids = kidsOf(shown).map((kid) => ({ value: kid.seat.id, label: kid.held?.title || kid.seat.id }));
  const items = [{ value: "", label: raised(t("this chat")) }, ...kids];
  openPicker({ title: raised(t("which chat takes it")), items, current: item.chat || "", onPick: async (chat) => {
    if (chat === (item.chat || "")) return;
    if (await changeBoard("move", item, chat)) toast(raised(t("passed to: {chat}", { chat: items.find((one) => one.value === chat)?.label || chat })));
  } });
}

function boardNodes() {
  const undo = tookOff?.seat === shown ? [{ key: `undo-${tookOff.item.id}`, kind: "undo", item: tookOff.item }] : [];
  const items = itemsOf(boards.get(shown));
  if (!items.length) return [...undo, { key: "none", kind: "none", text: t(boards.has(shown) ? "nothing asked yet. What you ask in this chat shows up here, with who is doing it." : "asking the chat for its board…") }];
  return [...undo, ...groupsOf(items).flatMap((group) => [{ key: `group-${group.kind}`, kind: "head", text: t(GROUP_SAYS[group.kind]) }, ...group.items.map((item) => ({ key: `ask-${item.id}`, kind: "ask", item }))])];
}

function undoRow({ item }) {
  const div = document.createElement("div");
  div.className = "bundo";
  div.append(Object.assign(document.createElement("span"), { textContent: raised(t("off the board: {title}", { title: nameOf(item) })) }), pressable(t("undo"), async () => { tookOff = null; await changeBoard("back", item); }));
  return div;
}

function pressable(label, onclick, quiet = false) {
  return Object.assign(document.createElement("button"), { type: "button", className: `bopt${quiet ? " quiet" : ""}`, textContent: raised(label), onclick });
}

function boardRow({ key }) {
  const div = document.createElement("div");
  div.className = "breq";
  div.innerHTML = '<button type="button" class="it"><span class="hexs"></span><b></b><time></time><p></p></button><div class="bopts"></div><div class="bmore" hidden></div>';
  div.firstChild.onclick = () => { tap(); toggleIn(openAsks, inSeat(key)); paintBoard(); };
  return div;
}

const answersTo = (item) => {
  if (item.state === "refused") return [pressable(t("fine by me"), () => takeOff(item)), pressable(t("I still want it"), () => tellAbout(item, t("I still want this one: {title}", { title: nameOf(item) })))];
  if (item.alone) return [pressable(t("ask again"), () => tellAbout(item, t("Please do this one now: {title}", { title: nameOf(item) })))];
  if (item.state === "waiting" && !item.options?.length) return [pressable(t("answer in the chat"), () => { tap(); goBack(); })];
  if (item.state === "waiting") return item.options.map((one) => pressable(one, () => tellAbout(item, `${nameOf(item)}: ${one}`)));
  const link = linkOf(item);
  return link ? [Object.assign(document.createElement("a"), { className: "bopt", textContent: raised(t("see the proof")), href: link, target: "_blank", rel: "noopener noreferrer" })] : [];
};

const chatNamed = (id) => (id ? device.replica.get(id)?.title || id : t("this chat"));

function stepSays({ what, note }) {
  if (what === "came") return t("it came onto the board");
  if (what === "queued") return note ? t("in line: {why}", { why: note }) : t("in line");
  if (what === "doing") return t("it was started");
  if (what === "waiting") return t("it asked you: {what}", { what: note });
  if (what === "answered") return t("you wrote: {what}", { what: note });
  if (what === "refused") return t("the AI does not want to do it: {why}", { why: note });
  if (what === "drop") return t("you took it off");
  if (what === "back") return t("you brought it back");
  if (what === "move") return t("you passed it to: {chat}", { chat: chatNamed(note) });
  return t("it is done");
}

function moreOf(item) {
  const quote = document.createElement("blockquote");
  quote.append(item.words || nameOf(item), Object.assign(document.createElement("small"), { textContent: raised(t("you, {when}", { when: clock(item.at) })) }));
  const log = document.createElement("ol");
  for (const one of item.log || []) {
    const row = document.createElement("li");
    row.append(Object.assign(document.createElement("time"), { textContent: clock(one.at) }), Object.assign(document.createElement("span"), { textContent: raised(stepSays(one)) }));
    log.append(row);
  }
  const acts = document.createElement("div");
  acts.className = "bacts";
  if (item.state === "done") acts.append(pressable(t("ask again"), () => tellAbout(item, t("Please do this one now: {title}", { title: nameOf(item) })), true));
  else {
    if (item.chat || kidsOf(shown).length) acts.append(pressable(t("pass to another chat"), () => passOn(item), true));
    if (item.state !== "refused") acts.append(pressable(t("not needed any more"), () => takeOff(item), true));
  }
  return [quote, log, acts];
}

function updateBoardRow(el, { key, item }) {
  const open = openAsks.has(inSeat(key));
  const kind = kindOf(item);
  const mark = JSON.stringify([item, open, kidsOf(shown).length, language]);
  if (el.askMark === mark) return;
  el.askMark = mark;
  const [says, vars, plain = ""] = lineOf(item);
  const row = el.firstChild;
  if (el.dataset.kind !== kind) row.querySelector(".hexs").innerHTML = hexOf(kind);
  el.dataset.kind = kind;
  row.setAttribute("aria-expanded", String(open));
  row.querySelector("b").textContent = nameOf(item);
  row.querySelector("time").textContent = raised(stampOf(item.at));
  row.querySelector("p").textContent = raised([item.chat ? chatNamed(item.chat) : "", says ? t(says, vars) : plain].filter(Boolean).join(" · "));
  el.querySelector(".bopts").replaceChildren(...answersTo(item));
  const more = el.querySelector(".bmore");
  more.hidden = !open;
  more.replaceChildren(...(open ? moreOf(item) : []));
}

function markInto(el, node) {
  const row = node.kind === "row" ? node.row : {};
  const marks = marksFor(boards.get(shown), row.lane === "events" ? row.value || {} : { text: row.intent?.text });
  const said = marks.map((one) => `${one.id}${one.kind}`).join(" ");
  if ((el.dataset.marks || "") === said) return;
  el.dataset.marks = said;
  el.querySelector(".bmarks")?.remove();
  if (!marks.length) return;
  const button = Object.assign(document.createElement("button"), { type: "button", className: "bmarks", innerHTML: marks.map((one) => hexOf(one.kind)).join("") });
  button.setAttribute("aria-label", t("open the board"));
  button.onclick = (event) => { event.stopPropagation(); tap(); openBoard(shown); };
  el.querySelector(".bub")?.append(button);
}

function openBoard(id, { push = true } = {}) {
  if (shown !== id) paintSeat(id);
  if (push) { rememberScroll(); land({ screen: "board", id }); }
  $("boardBody").replaceChildren();
  $("boardBody").scrollTop = 0;
  paintBoard();
  show("boardScreen", { over: "seatScreen" });
}

function paintBoard() {
  $("boardMeta").textContent = device.replica.get(shown)?.title || shown;
  patch($("boardBody"), boardNodes(), renderBoard, updateBoard);
}

function renderBoard(node) {
  if (node.kind === "undo") return undoRow(node);
  if (node.kind === "ask") return boardRow(node);
  return Object.assign(document.createElement(node.kind === "head" ? "h4" : "p"), { className: `${node.kind} up`, textContent: node.text });
}

function updateBoard(el, node) {
  if (node.kind === "ask") updateBoardRow(el, node);
}

function rememberScroll() {
  if (!shown) return;
  const thread = $("thread");
  const atBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
  scrolled.set(shown, { top: thread.scrollTop, atBottom });
}

function toTheEnd() {
  const thread = $("thread");
  thread.scrollTop = thread.scrollHeight;
  paintToBottom();
}

function settleScroll(id) {
  const thread = $("thread");
  const kept = scrolled.get(id);
  stick = !kept || kept.atBottom;
  const place = () => {
    if (shown !== id) return;
    if (stick) toTheEnd();
    else if (kept) { thread.scrollTop = kept.top; paintToBottom(); }
  };
  place();
  requestAnimationFrame(() => requestAnimationFrame(place));
  for (const wait of [80, 250, 600, 1200]) setTimeout(place, wait);
  for (const img of thread.querySelectorAll("img")) img.addEventListener("load", () => { if (stick) toTheEnd(); }, { once: true });
}

const titleShown = (id) => (id === BEING_BORN ? !born?.failed && born?.title : device.replica.get(id)?.title) || (id === BEING_BORN ? raised(t("new chat")) : id);

function paintSeat(id) {
  if (shown && shown !== id) { rememberScroll(); keepShownDraft({ now: true }); }
  if (born?.seat && born.seat !== id) forgetBirth();
  if (id !== BEING_BORN) leaveUnborn();
  if (dictation.into?.seat && dictation.into.seat !== id) dictation.leave();
  if (shown !== id) { hush(); replyTo(""); }
  shown = id;
  trimPicturesSoon();
  paintVoice();
  $("seatTitle").textContent = titleShown(id);
  settled = "";
  $("thread").innerHTML = "";
  paintKids();
  show("seatScreen", { over: underSeat() });
  paintThread();
  settleScroll(id);
  fillDraft(id);
  paintPills();
}

const carries = (box) => box.pictures.length + box.files.length + box.coming > 0;

function paintBox() {
  for (const [id, box] of [["box", SEAT_BOX], ["draftBox", DRAFT_BOX]]) $(id).classList.toggle("blank", !$(box.typed).value.trim() && !carries(box));
}

function openSeat(id, { replace = false } = {}) {
  const here = whereAmI();
  if (here.screen === "seat" && here.id === id) { paintSeat(id); return; }
  const down = here.screen === "seat" && isUnder(id, here.id);
  land({ screen: "seat", id, from: here.screen === "others" ? "others" : here.from || "" }, { replace: replace || (here.screen === "seat" && !down) });
  paintSeat(id);
}

function paintDraft() {
  const mac = macOnline();
  $("draftMeta").textContent = mac ? `${mac.name} · ${t("online")}` : synced ? t("nothing online") : "";
  $("whereMac").classList.toggle("on", whereWanted === "local");
  $("whereCloud").classList.toggle("on", whereWanted === "cloud");
  paintDraftPills(offers.data);
}

const NEW_MODE_KEY = "hive-phone-new";
const SCREEN_OPENS_MS = 480;
let bornTalking = false;

function keepNewMode(mode) {
  try { localStorage.setItem(NEW_MODE_KEY, mode); } catch {}
}

function newChatByTyping() {
  try { return localStorage.getItem(NEW_MODE_KEY) === "type"; } catch { return false; }
}

function newChat() {
  lookForTheMac().then(warmTheMac);
  if (!cellOn() || !canListen() || !macOnline() || newChatByTyping() || dictation.state === "writing") return openDraft();
  tap();
  listen(DRAFT_BOX);
  bornTalking = true;
  openDraft({ typing: false });
}

function dropVoice() {
  const leaves = bornTalking && whereAmI().screen === "draft" && !$("draftTyped").value.trim() && !DRAFT_BOX.pictures.length && !DRAFT_BOX.files.length;
  if (leaves) goBack();
  voicing.close({ stay: leaves });
  dictation.cancel();
}

function typeInstead() {
  keepNewMode("type");
  dictation.cancel();
  $("draftTyped").focus({ preventScroll: true });
}

function cleanDraft() {
  for (const note of $("draftThread").querySelectorAll(".note, .trouble")) note.remove();
  $("draftHint").hidden = false;
}

function bringOffers() {
  offers.list().then((said) => { paintDraftPills(said); if (whereAmI().screen === "draft") warmTheMac(); }).catch(() => {});
  lookForTheMac();
}

function openDraft({ typing = true } = {}) {
  land({ screen: "draft" });
  shown = "";
  cleanDraft();
  paintDraft();
  if (synced) bringOffers();
  show("draftScreen");
  if (typing) setTimeout(() => { if (whereAmI().screen === "draft") $("draftTyped").focus({ preventScroll: true }); }, SCREEN_OPENS_MS);
}

function draftTrouble(trouble) {
  cleanDraft();
  $("draftHint").hidden = true;
  $("draftThread").append(troubleBlock(trouble));
  $("draftThread").scrollTop = $("draftThread").scrollHeight;
}

function missionKept() {
  try { return localStorage.getItem(MISSION_KEY) || ""; } catch { return ""; }
}

function keepMission(text) {
  try { text ? localStorage.setItem(MISSION_KEY, text) : localStorage.removeItem(MISSION_KEY); } catch {}
}

function restDraft() {
  $("draftSend").disabled = false;
  $("draftTyped").disabled = false;
}

function lookForTheMac() {
  if (!macSeen.job || Date.now() - macSeen.at > MAC_FRESH_MS) macSeen = { at: Date.now(), job: device.refreshPeople().catch(() => {}) };
  return macSeen.job;
}

function askTheMacToWarm(payload) {
  const mac = macOnline();
  if (mac) device.ask(mac.fingerprint, "warm", payload, { timeoutMs: 20000 }).catch(() => {});
}

function warmTheMac() {
  if (whereWanted !== "local") return coolTheMac();
  const wanted = { agent: draftAgent(offers.data), model: draftPick.model, account: draftPick.account };
  if (warmed === JSON.stringify(wanted)) return;
  warmed = JSON.stringify(wanted);
  askTheMacToWarm(wanted);
}

function coolTheMac() {
  if (!warmed) return;
  warmed = "";
  if (!pendingBirth) askTheMacToWarm({ drop: true });
}

function showBeingBorn(text, sending, files = []) {
  const again = shown === BEING_BORN && !!born?.failed;
  born = { text, pictures: [...sending], files: [...files], title: titleOfMission(text), where: whereWanted, at: Date.now(), seat: "", slow: false, next: again && born.next, failed: null, coming: !again };
  if (again) return paintBirth();
  morph("send", {
    before: () => ({ home: $("draftScreen"), ask: text ? $("draftTyped") : null }),
    after: () => ({ chat: $("seatScreen"), ask: text ? $("thread").querySelector(".mine .bub") : null }),
    change: () => {
      if (!born) return;
      born.coming = false;
      const at = born.seat || BEING_BORN;
      land({ screen: "seat", id: at }, { replace: true });
      paintSeat(at);
    }
  });
}

function forgetBirth() {
  for (const one of born?.pictures || []) URL.revokeObjectURL(one.preview);
  born = null;
}

function giveUpBirth(wrong) {
  const trouble = birthTrouble(wrong);
  const lost = born;
  clearTimeout(pendingBirth?.timer);
  pendingBirth = null;
  restDraft();
  if (lost && !$("draftTyped").value) $("draftTyped").value = lost.text;
  if (lost && !DRAFT_BOX.pictures.length) DRAFT_BOX.pictures = lost.pictures;
  if (lost && !DRAFT_BOX.files.length) DRAFT_BOX.files = lost.files;
  keepMission($("draftTyped").value);
  paintTray(DRAFT_BOX);
  if (lost && (lost.coming || shown === BEING_BORN)) {
    lost.failed = trouble;
    lost.slow = false;
    if (!lost.coming) paintBirth();
    return;
  }
  born = null;
  if (whereAmI().screen === "draft") { fitMission(); draftTrouble(trouble); }
  else toast(raised(t("the chat did not open. Your message is in the new chat")));
}

function paintBirth() {
  stick = true;
  $("seatTitle").textContent = titleShown(BEING_BORN);
  paintThread();
}

function birthAgain() {
  if (!born?.failed || pendingBirth) return;
  whereWanted = born.where;
  $("draftCompose").requestSubmit();
}

function leaveUnborn() {
  if (!born?.failed) return;
  born = null;
  const typed = $("typed").value.trim();
  if (typed) $("draftTyped").value = [$("draftTyped").value.trim(), typed].filter(Boolean).join("\n\n");
  const room = PICTURES_CEILING - DRAFT_BOX.pictures.length;
  DRAFT_BOX.pictures.push(...SEAT_BOX.pictures.splice(0, room));
  DRAFT_BOX.files.push(...SEAT_BOX.files.splice(0, FILES_CEILING - DRAFT_BOX.files.length));
  $("typed").value = "";
  $("send").disabled = false;
  $("seatScreen").classList.remove("unborn");
  paintTray(DRAFT_BOX);
  paintTray(SEAT_BOX);
}

function editBirth() {
  if (!born?.failed) return;
  leaveUnborn();
  shown = "";
  land({ screen: "draft" }, { replace: true });
  cleanDraft();
  paintDraft();
  withoutMotion(() => show("draftScreen"));
  fitMission();
  $("draftTyped").focus({ preventScroll: true });
}

function becomeSeat(id) {
  if (!born) return;
  born.seat = id;
  born.failed = null;
  if (born.coming) return;
  if (shown !== BEING_BORN) { forgetBirth(); return; }
  land({ screen: "seat", id, from: "" }, { replace: true });
  shown = id;
  settled = id;
  $("seatTitle").textContent = titleShown(id);
  paintKids();
  paintThread();
  keepShownDraft();
  $("send").disabled = false;
  if (born.next) $("compose").requestSubmit();
}

function openWhenItLands(name) {
  if (!name) return;
  if (device.seats.has(name)) { becomeSeat(name); return; }
  const until = Date.now() + 120000;
  const once = device.listen(() => {
    if (device.seats.has(name)) { once(); becomeSeat(name); }
    else if (Date.now() > until) once();
  });
}

function lateBirthTrouble(note) {
  if (born.seat) return toast(raised(t("the chat did not open")));
  giveUpBirth(new Error(note.error));
}

function landBirth(note) {
  if (!pendingBirth || note.id !== pendingBirth.id) {
    if (note.error && born?.birth === note.id && !born.failed) lateBirthTrouble(note);
    return;
  }
  clearTimeout(pendingBirth.timer);
  if (note.error) { giveUpBirth(new Error(note.error)); return; }
  pendingBirth = null;
  keepMission("");
  restDraft();
  openWhenItLands(note.chat || note.name);
}

const pageId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())).replace(/[^a-z0-9-]/gi, "");

function dropRenderedPage() {
  for (const box of document.querySelectorAll(".pagebox .pagefull")) box.remove();
}

async function openRenderedPage(state, { push = true } = {}) {
  const wanted = { screen: "render", seat: String(state.seat || ""), blob: String(state.blob || ""), title: pageTitleOf(state.title) };
  if (!wanted.seat || !wanted.blob) return;
  if (push) { rememberScroll(); land(wanted); }
  pageShown = wanted;
  shown = "";
  $("pageTitle").textContent = wanted.title;
  $("pageMeta").textContent = t("page");
  dropRenderedPage();
  const box = document.createElement("div");
  box.className = "pagefull";
  $("pageBox").appendChild(box);
  show("pageScreen");
  await pageInto(box, { seat: wanted.seat, blob: wanted.blob, title: wanted.title, fit: false, still: () => pageShown === wanted && box.isConnected });
}

const FILE_GONE = {
  missing: "the computer does not have this file",
  outside: "this file is outside the chat's folder: open it on the computer",
  unplaced: "the chat is not open on the computer: open it there and tap the file again",
  big: "this file is too big for the phone: open it on the computer",
  changed: "the file changed on the way here",
  failed: "the file did not come from the computer"
};
const FILE_AGAIN = new Set(["changed", "failed", "unplaced"]);
const FILE_TROUBLE = [
  [/does not answer that/, "the Hive on the computer is older than this page: update it there to open files here"],
  [/not listening/, "your computer is not listening right now: open the Hive there first"],
  [/only your own devices/, "this chat runs on another person's computer: the file stays there"]
];

let fileOpen = null;

const bringFile = createFiles({ ask: ({ computer, ...asked }) => device.ask(computer, "file", asked, { timeoutMs: FILE_WAIT_MS }), decode: fromStdB64 });

function leaveFile() {
  const left = fileOpen;
  if (!left) return;
  fileOpen = null;
  for (const media of left.stage.querySelectorAll("video, audio")) media.pause();
  setTimeout(() => { left.stage.remove(); for (const undo of left.undo) undo(); }, SLIDE_MS);
}

function computerOf(seat) {
  if (seat.runnerKind !== "mac") return macOnline();
  return device.people.find((one) => one.fingerprint === seat.runner && one.online && one.agreer) || null;
}

function sizeSaid(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const [n, unit] = bytes >= 1 << 20 ? [bytes / (1 << 20), "MB"] : [bytes / 1024, "KB"];
  return `${n.toLocaleString(locale(), { maximumFractionDigits: n < 10 ? 1 : 0 })} ${unit}`;
}

function canShare(file) {
  try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; }
}

const inTheApp = () => typeof globalThis.ReactNativeWebView?.postMessage === "function";
const holdIsOurs = () => cellOn() && (!inTheApp() || typeof globalThis.toolsAppHaptic === "function");

async function handOver() {
  const { copy, url } = fileOpen || {};
  if (!copy) return;
  if (canShare(copy)) { try { await navigator.share({ files: [copy] }); } catch {} return; }
  Object.assign(document.createElement("a"), { href: url, download: copy.name }).click();
}

function fileSays(open, text, button = null) {
  const say = Object.assign(document.createElement("div"), { className: "filesay" });
  say.append(Object.assign(document.createElement("div"), { className: "up", textContent: text }));
  if (button) say.append(Object.assign(document.createElement("button"), { type: "button", className: "btn up", textContent: button.label, onclick: button.onPick }));
  open.stage.className = "filestage mid";
  open.stage.replaceChildren(say);
}

function fileComing(open) {
  const text = Object.assign(document.createElement("div"), { className: "up", textContent: t("fetching from the computer…") });
  const track = Object.assign(document.createElement("div"), { className: "track", innerHTML: "<i></i>", hidden: true });
  const say = Object.assign(document.createElement("div"), { className: "filesay" });
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", t("fetching from the computer…"));
  say.append(text, track);
  open.stage.className = "filestage mid";
  open.stage.replaceChildren(say);
  return (share, size) => {
    track.hidden = false;
    track.style.setProperty("--got", share.toFixed(3));
    track.setAttribute("aria-valuenow", String(Math.round(share * 100)));
    text.textContent = t("{got} of {size}", { got: sizeSaid(share * size), size: sizeSaid(size) });
  };
}

function cannotShow(open) {
  const text = open.goesOut ? t("this phone does not show this kind of file") : t("this phone does not show this kind of file: open it on the computer");
  fileSays(open, text, open.goesOut ? { label: t("open in another app"), onPick: handOver } : null);
}

function readableInto(open, file, kind) {
  const bytes = file.parts[0].subarray(0, TEXT_PREVIEW_BYTES);
  const cut = !file.whole || bytes.length < file.size;
  const read = decodePreviewText(bytes, { cut });
  if (read.error) return cannotShow(open);
  const table = kind === "table" ? previewTable(cut ? read.text.slice(0, read.text.lastIndexOf("\n") + 1) : read.text, file.name, file.type) : null;
  const rows = table?.rows.slice(0, FILE_ROWS);
  const notes = [cut ? t("only the first {size} of {all}", { size: sizeSaid(bytes.length), all: sizeSaid(file.size) }) : "", rows && !cut && rows.length < table.total ? t("only the first {n} rows of {all}", { n: rows.length, all: table.total }) : ""].filter(Boolean);
  open.stage.className = "filestage read";
  open.stage.replaceChildren(...notes.map((textContent) => Object.assign(document.createElement("p"), { className: "filecut up", textContent })));
  if (kind === "text") {
    const pre = Object.assign(document.createElement("pre"), { className: "filetext", textContent: read.text });
    open.stage.append(pre);
    if (open.wanted.line > 1 && pre.firstChild) scrollToLine(pre.firstChild, open.wanted.line);
    return;
  }
  const body = Object.assign(document.createElement("div"), { className: "md" });
  if (table) body.append(tableOf(rows));
  else { body.innerHTML = renderMarkdown(withoutFrontMatter(read.text).trim()); dressMarkdown(body, { file: open.wanted }); }
  open.stage.append(body);
}

function scrollToLine(words, line) {
  const at = Math.min(lineStart(words.data, line), Math.max(0, words.length - 1));
  const range = document.createRange();
  range.setStart(words, at);
  range.setEnd(words, Math.min(words.length, at + 1));
  const box = $("fileBox");
  box.scrollTop += range.getBoundingClientRect().top - box.getBoundingClientRect().top - 80;
}

function tableOf(rows) {
  const [head = [], ...rest] = rows;
  const wide = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const line = (row, tag) => {
    const tr = document.createElement("tr");
    tr.append(...Array.from({ length: wide }, (_, at) => Object.assign(document.createElement(tag), { textContent: row[at] ?? "" })));
    return tr;
  };
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");
  thead.append(line(head, "th"));
  tbody.append(...rest.map((row) => line(row, "td")));
  table.append(thead, tbody);
  const scroll = Object.assign(document.createElement("div"), { className: "md-table-scroll" });
  const box = Object.assign(document.createElement("div"), { className: "md-table" });
  scroll.append(table);
  box.append(scroll);
  return box;
}

function playerInto(open, kind) {
  const media = document.createElement(kind);
  Object.assign(media, { controls: true, playsInline: true, preload: "metadata", src: kind === "video" ? `${open.url}#t=0.001` : open.url, onerror: () => { if (fileOpen === open) cannotShow(open); } });
  media.setAttribute("aria-label", open.copy.name);
  open.stage.className = "filestage mid";
  open.stage.replaceChildren(media);
}

function pictureInto(open) {
  const img = opensLarge(document.createElement("img"));
  img.alt = open.copy.name;
  img.onerror = () => { if (fileOpen === open) cannotShow(open); };
  img.src = open.url;
  open.stage.className = "filestage mid";
  open.stage.replaceChildren(img);
}

async function pdfScreen(open) {
  const still = () => fileOpen === open;
  const data = new Uint8Array(await open.copy.arrayBuffer());
  const shownPdf = await pdfInto(open.stage, { data, scroller: $("fileBox"), still, pageName: (n, all) => t("page {n} of {all}", { n, all }) });
  if (!shownPdf) return;
  if (!still()) return shownPdf.close();
  open.undo.push(shownPdf.close);
  open.stage.className = "filestage pdf";
  $("fileMeta").textContent = [shownPdf.pages === 1 ? t("1 page") : t("{n} pages", { n: shownPdf.pages }), sizeSaid(open.copy.size)].join(" · ");
  open.stage.onclick = (event) => {
    const page = event.target.closest(".pdfpage");
    if (!page) return;
    const before = page.getBoundingClientRect();
    const x = (event.clientX - before.left) / before.width;
    const y = (event.clientY - before.top) / before.height;
    open.stage.classList.toggle("near");
    const after = page.getBoundingClientRect();
    $("fileBox").scrollLeft += after.left + x * after.width - event.clientX;
    $("fileBox").scrollTop += after.top + y * after.height - event.clientY;
    shownPdf.redraw();
  };
}

function showFile(open, file, kind) {
  if (file.whole) {
    open.copy = new File(file.parts, file.name, { type: file.type.split(";")[0] });
    open.url = URL.createObjectURL(open.copy);
    open.undo.push(() => URL.revokeObjectURL(open.url));
    open.goesOut = canShare(open.copy) || !inTheApp();
    $("fileShare").hidden = !open.goesOut;
  }
  if (HEAD_ONLY.has(kind)) return readableInto(open, file, kind);
  if (kind === "video" || kind === "audio") return playerInto(open, kind);
  if (kind === "image") return pictureInto(open);
  if (kind === "pdf") return pdfScreen(open);
  if (kind !== "html") return cannotShow(open);
  open.stage.className = "filestage whole";
  return open.copy.text().then((html) => { if (fileOpen === open) pageFrameInto(open.stage, { html, title: file.name, fit: false }); });
}

async function fileFrom(id, path, options) {
  const seat = device.seats.get(id);
  const computer = computerOf(seat)?.fingerprint;
  if (seat.person !== device.person) return { why: t("this chat runs on another person's computer: the file stays there") };
  if (!computer) return { why: t("your computer is not listening right now: open the Hive there first"), again: true };
  try {
    const file = await bringFile({ computer, seat: id, where: seat.runnerKind === "pod" ? "cloud" : "local", path }, options);
    return file.gone ? { why: t(FILE_GONE[file.gone] || FILE_GONE.failed), again: FILE_AGAIN.has(file.gone) || !FILE_GONE[file.gone] } : { file };
  } catch (wrong) {
    return { why: t(FILE_TROUBLE.find(([shape]) => shape.test(wrong.message))?.[1] || FILE_GONE.failed), again: true };
  }
}

async function openFile({ seat: id, path, line = 0 }, { push = true } = {}) {
  const seat = device.seats.get(id);
  if (!seat || !path) return;
  const wanted = { screen: "file", seat: id, path, line };
  if (shown !== id) paintSeat(id);
  if (push) { rememberScroll(); land(wanted); }
  leaveFile();
  const open = { wanted, stage: document.createElement("div"), undo: [], copy: null, url: "", goesOut: false };
  const still = () => fileOpen === open;
  fileOpen = open;
  const kind = filePreviewKind(fileNameOf(path));
  $("fileTitle").textContent = plainNameOf(path);
  $("fileMeta").textContent = raised(t(FILE_WORDS[kind]));
  $("fileShare").hidden = true;
  $("fileBox").replaceChildren(open.stage);
  $("fileBox").scrollTo(0, 0);
  const onShare = fileComing(open);
  show("fileScreen", { over: "seatScreen" });
  const slid = new Promise((done) => { setTimeout(done, SLIDE_MS); });
  const again = { label: t("try again"), onPick: () => openFile(wanted, { push: false }) };
  const said = await fileFrom(id, path, { headOnly: HEAD_ONLY.has(kind), onShare, still });
  await slid;
  if (!still()) return;
  if (said.why) return fileSays(open, said.why, said.again ? again : null);
  $("fileMeta").textContent = `${raised(t(FILE_WORDS[kind]))} · ${sizeSaid(said.file.size)}`;
  try { await showFile(open, said.file, kind); }
  catch {
    if (!still()) return;
    if (open.copy) return cannotShow(open);
    fileSays(open, t(FILE_GONE.failed), again);
  }
}

function openAsked(params, { files }) {
  const chat = params.get("open");
  if (params.has("code") || params.has("forget") || (chat ? !device.seats.has(chat) : !startsNew(params))) return false;
  const box = chat ? SEAT_BOX : DRAFT_BOX;
  if (chat ? shown !== chat : whereAmI().screen !== "draft") emptyBox(box);
  enter(params, bringsShared(params) ? awaitGift(box, files) : null);
  return true;
}

function emptyBox(box) {
  for (const one of box.pictures) URL.revokeObjectURL(one.preview);
  box.pictures = [];
  box.files = [];
  box.emptied += 1;
  paintTray(box);
}

function attach() {
  app.ready();
  openHere(openAsked);
  device.listen((note) => {
    if (note.kind === "state") { streamUp = note.up; net.stream(note.up); paintHeader(); if (note.up) bringFailedPictures(); }
    if (note.kind === "caught-up") sendWhatWaited();
    if (note.kind === "caught-up" || note.kind === "offer") offers.bring();
    if (note.kind === "caught-up" || (note.kind === "presence" && note.online)) knock();
    if (note.kind === "revoked") { toast(t("this device was taken out of the Hive on the computer")); }
    if (note.kind === "seat-reborn" && note.seat === shown) { $("thread").innerHTML = ""; }
    if (note.kind === "seat-gone" && note.seat === shown) { shown = ""; if (whereAmI().screen === "seat") history.back(); else show("fleet"); }
    if (note.kind === "birth-done") landBirth(note);
    if (note.kind === "draft") soakDraft(note);
    if (["event", "intent", "caught-up", "seat", "seat-gone", "seat-reborn", "presence", "roster"].includes(note.kind)) askPaint({ fleet: true, thread: !!shown && (!note.seat || note.seat === shown) });
  });
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = url; });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  URL.revokeObjectURL(url);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), preview: URL.createObjectURL(blob), w: canvas.width, h: canvas.height };
}

function paintTray(box) {
  const tray = $(box.tray);
  tray.hidden = !carries(box);
  tray.innerHTML = "";
  box.pictures.forEach((one, at) => {
    const th = document.createElement("div");
    th.className = "th";
    const img = document.createElement("img");
    img.src = one.preview;
    const drop = document.createElement("button");
    drop.type = "button";
    drop.setAttribute("aria-label", t("remove"));
    drop.onclick = () => { URL.revokeObjectURL(one.preview); box.pictures.splice(at, 1); paintTray(box); };
    th.append(img, drop);
    tray.appendChild(th);
  });
  for (const file of box.files) {
    const th = document.createElement("div");
    th.className = "th paper";
    th.innerHTML = `${IC_PAPER}<b></b>`;
    th.querySelector("b").textContent = file.name;
    const drop = document.createElement("button");
    drop.type = "button";
    drop.setAttribute("aria-label", `${t("remove")} ${file.name}`);
    drop.onclick = () => { box.files = box.files.filter((one) => one !== file); paintTray(box); };
    th.append(drop);
    tray.appendChild(th);
  }
  for (let left = box.coming; left > 0; left -= 1) tray.appendChild(Object.assign(document.createElement("div"), { className: "th coming" }));
  growTyped();
}

function keepPlaceFor(box, files) {
  if (box.coming === files) return;
  box.coming = files;
  paintTray(box);
}

async function addPictures(box, files) {
  const list = [...(files || [])].filter((one) => one && one.type?.startsWith("image/"));
  if (!list.length) { if (files?.length) toast(t("that is not a picture")); return; }
  const { emptied } = box;
  for (const file of list) {
    const one = box.pictures.length < PICTURES_CEILING ? await shrink(file).catch(() => null) : null;
    if (box.emptied !== emptied) {
      if (one) URL.revokeObjectURL(one.preview);
      return;
    }
    if (box.pictures.length >= PICTURES_CEILING) {
      if (one) URL.revokeObjectURL(one.preview);
      toast(t("up to {n} pictures in one message", { n: PICTURES_CEILING }));
      break;
    }
    if (one) box.pictures.push(one);
  }
  paintTray(box);
}

function addFiles(box, files) {
  const list = files.filter((one) => one.size && one.size <= FILE_BYTES);
  if (files.some((one) => one.size > FILE_BYTES)) toast(raised(t("that file is over the attachment limit")));
  const room = FILES_CEILING - box.files.length;
  if (list.length > room) toast(t("up to {n} files in one message", { n: FILES_CEILING }));
  box.files.push(...list.slice(0, room));
  box.files.forEach(readyPoster);
  paintTray(box);
}

function typeShared(box, text) {
  $(box.typed).value = [$(box.typed).value.trim(), text].filter(Boolean).join("\n\n");
  if (box === SEAT_BOX) {
    growTyped();
    keepShownDraft({ now: true });
    return;
  }
  keepMission($(box.typed).value);
  fitMission();
}

const takeShared = (box) => async ({ text, files }) => {
  if (text) typeShared(box, text);
  const images = files.filter((one) => one.type.startsWith("image/")).slice(0, PICTURES_CEILING - box.pictures.length);
  const { emptied } = box;
  if (images.length) await addPictures(box, images);
  if (box.emptied !== emptied) return;
  addFiles(box, files.filter((one) => !images.includes(one)));
  keepPlaceFor(box, 0);
};

let gift = null;

function dropGift() {
  if (!gift) return;
  gift.stop();
  keepPlaceFor(gift.box, 0);
  gift = null;
}

function awaitGift(box, files = 0) {
  dropGift();
  const mine = { box, stop: () => {}, taken: null };
  gift = mine;
  mine.taken = new Promise((done) => { mine.stop = receiveShared(done, { coming: (n) => keepPlaceFor(mine.box, n) }); });
  keepPlaceFor(box, files);
  return mine;
}

async function landGift(mine, box) {
  const files = mine.box.coming;
  if (mine.box !== box) {
    keepPlaceFor(mine.box, 0);
    mine.box = box;
    keepPlaceFor(box, files);
  }
  const shared = await mine.taken;
  if (gift === mine) gift = null;
  await takeShared(box)(shared);
}

function picturesPasted(box) {
  return (event) => {
    const files = [...(event.clipboardData?.files || [])].filter((one) => one.type.startsWith("image/"));
    if (!files.length) return;
    event.preventDefault();
    addPictures(box, files);
  };
}

async function sendAhead(mac, one) {
  try {
    const said = await device.ask(mac.fingerprint, "picture", { mime: "image/jpeg", data: toB64(one.bytes) }, { timeoutMs: PICTURE_WAIT_MS });
    return said.picture;
  } catch (wrong) {
    throw /does not answer that/.test(wrong.message) ? new Error("the Hive on the computer is older than this page: update it there to send pictures with a new chat") : wrong;
  }
}

async function sendFileAhead(mac, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let attachment = "";
  try {
    for (let from = 0; from < bytes.length; from += FILE_PIECE_BYTES) {
      const said = await device.ask(mac.fingerprint, "attachment", { name: file.name, attachment, from, data: toB64(bytes.subarray(from, from + FILE_PIECE_BYTES)) }, { timeoutMs: PICTURE_WAIT_MS });
      attachment = said.attachment;
    }
  } catch (wrong) {
    throw /does not answer that/.test(wrong.message) ? new Error("the Hive on the computer is older than this page: update it there to send files with a new chat") : wrong;
  }
  return attachment;
}

async function sendFilesAhead(mac, files) {
  const sent = [];
  for (const file of files) {
    const attachment = await sendFileAhead(mac, file);
    rememberFilm(attachment, file);
    sent.push(attachment);
  }
  return sent;
}

function thumbsInto(div, list) {
  if (!list.length) return;
  const pics = document.createElement("div");
  pics.className = "pics";
  for (const one of list) {
    const frame = document.createElement("div");
    frame.className = "pic";
    frame.dataset.state = "here";
    sizeFrame(frame, one.w, one.h);
    const img = document.createElement("img");
    img.alt = t("picture");
    img.src = URL.createObjectURL(new Blob([one.bytes], { type: "image/jpeg" }));
    img.onload = () => {
      URL.revokeObjectURL(img.src);
      if (!one.w) sizeFrame(frame, img.naturalWidth, img.naturalHeight);
      if (stick) toTheEnd();
    };
    frame.appendChild(img);
    pics.appendChild(frame);
  }
  div.appendChild(pics);
}

const dictation = createDictation({
  ask: (payload) => {
    const mac = macOnline();
    if (!mac) return Promise.reject(new Error("your computer is not listening right now"));
    return device.ask(mac.fingerprint, "dictation", payload.voice ? { voice: toB64(payload.voice) } : {}, { timeoutMs: payload.voice ? VOICE_WAIT_MS : VOICE_READY_MS });
  },
  onChange: paintVoice,
  onLevel: paintLevel,
  onWords: (into, words) => {
    putWords(into, words);
    if (into.send && $(into.box.screen).classList.contains("on") && (!into.seat || into.seat === shown)) $(into.box.form).requestSubmit();
  },
  onTrouble: (why) => toast(t(why))
});

function putWords({ box, seat }, words) {
  if (seat && seat !== shown) {
    const held = device.replica.get(seat);
    const kept = held?.draft || "";
    keepDraft(seat, whereTheWordsGo(words, kept, kept.length).text, { now: true });
    toast(t("what you said is waiting in {n}", { n: held?.title || seat }));
    return;
  }
  if (!$(box.screen).classList.contains("on")) toast(t("what you said is waiting in {n}", { n: t("new chat") }));
  const typed = $(box.typed);
  const { text, cursor } = whereTheWordsGo(words, typed.value, typed.selectionStart);
  typed.value = text;
  typed.setSelectionRange(cursor, cursor);
  typed.dispatchEvent(new Event("input"));
}

const voicing = createVoicing({ box: $("voicing"), t, raised });

function paintVoice() {
  const { state, into, since, why } = dictation;
  if (state === "hearing" && paintVoice.was !== "hearing") feel("pick");
  paintVoice.was = state;
  if (cellOn()) {
    if (!into) bornTalking = false;
    if (into && (!into.seat || into.seat === shown)) voicing.paint({ state, since, why, fresh: into.box === DRAFT_BOX, held: !!into.held, on: $(into.box.screen) });
    else voicing.close();
    keepAwake(state === "hearing");
    return;
  }
  for (const box of [SEAT_BOX, DRAFT_BOX]) {
    const here = into?.box === box && (!into.seat || into.seat === shown);
    const strip = $(box.voice);
    strip.hidden = !here;
    strip.parentElement.classList.toggle("talking", here);
    if (!here) continue;
    const hearing = state === "hearing";
    strip.classList.toggle("failed", state === "failed");
    strip.querySelector(".vlive").hidden = !hearing;
    strip.querySelector(".vok").hidden = !hearing;
    strip.querySelector(".vagain").hidden = state !== "failed";
    strip.querySelector(".vsaid").hidden = hearing;
    strip.querySelector(".vsaid").textContent = t(state === "opening" ? "opening the microphone…" : state === "writing" ? "turning it into text on your computer…" : why);
    if (hearing) tickVoice(strip, since);
  }
  if (state === "failed" && $(into.box.voice).hidden) toast(t(why));
  keepAwake(state === "hearing");
  fitCompose();
}

function tickVoice(strip, since) {
  clearInterval(tickVoice.timer);
  const clockFace = strip.querySelector(".vclock");
  strip.querySelector(".vlive").setAttribute("aria-label", t("recording"));
  strip.querySelector(".vwave").innerHTML = "<i></i>".repeat(WAVE_BARS);
  const tick = () => {
    if (dictation.state !== "hearing") return clearInterval(tickVoice.timer);
    const seconds = Math.floor((Date.now() - since) / 1000);
    clockFace.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };
  tick();
  tickVoice.timer = setInterval(tick, 250);
}

function paintLevel(level) {
  if (cellOn()) return voicing.level(level);
  const wave = $(dictation.into?.box.voice || "voice").querySelector(".vwave");
  const oldest = wave.firstElementChild;
  if (!oldest) return;
  oldest.style.transform = `scaleY(${Math.max(0.12, level)})`;
  wave.appendChild(oldest);
}

async function keepAwake(wanted) {
  if (wanted === !!keepAwake.wanted) return;
  keepAwake.wanted = wanted;
  if (!wanted) { keepAwake.lock?.release().catch(() => {}); keepAwake.lock = null; return; }
  const lock = await navigator.wakeLock?.request("screen").catch(() => null);
  if (keepAwake.wanted) keepAwake.lock = lock;
  else lock?.release().catch(() => {});
}

const SLIDE_CANCELS = 110;
const twoFrames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

function listen(box, { held = false } = {}) {
  if (!macOnline()) return toast(t("your computer is not listening right now: open the Hive there first"));
  if (dictation.state === "writing") return toast(t("still writing the last recording"));
  hush();
  dictation.start({ box, held, seat: box === SEAT_BOX ? shown : "" }, { ready: twoFrames() });
}

function talkWhileHeld(box) {
  const mine = () => dictation.into?.held && dictation.into.box === box;
  whenHeld($(box.talk), {
    find: () => (holdIsOurs() && dictation.state === "idle" ? $(box.talk) : null),
    start: () => { feel("hold"); listen(box, { held: true }); },
    move: (on, at, from) => {
      if (!mine()) return;
      voicing.slide(at.x - from.x);
      if (from.x - at.x < SLIDE_CANCELS) return;
      feel("wrong");
      dictation.cancel();
    },
    end: (on, at, { lost }) => {
      if (!mine()) return;
      dictation.into.held = false;
      if (lost || dictation.state !== "hearing") return paintVoice();
      dictation.into.send = true;
      feel("tap");
      dictation.finish();
    }
  });
}

function wireVoice(box) {
  const strip = $(box.voice);
  $(box.talk).hidden = !canListen();
  $(box.talk).onmousedown = (event) => event.preventDefault();
  $(box.talk).onclick = () => {
    if (box === DRAFT_BOX) keepNewMode("voice");
    listen(box);
  };
  talkWhileHeld(box);
  strip.onmousedown = (event) => event.preventDefault();
  strip.querySelector(".vx").onclick = dictation.cancel;
  strip.querySelector(".vok").onclick = dictation.finish;
  strip.querySelector(".vagain").onclick = dictation.again;
}

let composeTall = 0;
const place = createPlace({ thread: $("thread"), foot: () => $("compose").offsetHeight, sticks: () => stick, toTheEnd });

function fitCompose() {
  const tall = $("compose").offsetHeight;
  if (tall !== composeTall) document.documentElement.style.setProperty("--compose-h", `${tall}px`);
  composeTall = tall;
  if (shown) place.resized(shown);
}

async function peopleList() {
  if (Date.now() - people.at < PEOPLE_FRESH_MS) return people.list;
  if (people.job) return people.job;
  const mac = macOnline();
  if (!mac) throw new Error(t("your computer is not listening right now"));
  people.job = device.ask(mac.fingerprint, "people", {}, { timeoutMs: 8000 }).then((said) => {
    people = { at: Date.now(), list: (said.people || []).filter((one) => one.name && !one.mine), job: null };
    return people.list;
  }).catch((wrong) => { people.job = null; throw wrong; });
  return people.job;
}

function chipsInto(box, mark, items, start, before, hints = {}) {
  const typed = $("typed");
  box.innerHTML = "";
  for (const item of items.slice(0, 30)) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "sg";
    chip.innerHTML = `<b></b><span></span><small></small>`;
    chip.querySelector("b").textContent = mark;
    chip.querySelector("span").textContent = mark === "@" ? item.split("/").slice(-2).join("/") : item;
    chip.querySelector("small").textContent = hints[item] || "";
    chip.onclick = () => {
      const after = typed.value.slice(before.length);
      typed.value = `${typed.value.slice(0, start)}${mark}${item} ${after}`;
      const caret = start + mark.length + item.length + 1;
      typed.focus();
      typed.setSelectionRange(caret, caret);
      growTyped();
      paintSuggest();
    };
    box.appendChild(chip);
  }
}

function noneChip(box, text) {
  box.innerHTML = "";
  const chip = document.createElement("span");
  chip.className = "sg none";
  chip.textContent = text;
  box.appendChild(chip);
}

function paintSuggest() {
  const box = $("suggest");
  const typed = $("typed");
  const before = typed.value.slice(0, typed.selectionStart ?? typed.value.length);
  const slash = before.match(/(^|\s)\/([\w:-]*)$/);
  const hash = before.match(/(^|[\s([{'"])#([\w.-]*)$/);
  const at = before.match(/(^|[\s([{'"])@([\w./~-]*)$/);
  const tilde = before.match(/(^|[\s([{'"])~([a-z0-9-]*)$/i);
  const found = slash || hash || at || tilde;
  if (!found) { box.hidden = true; box.innerHTML = ""; fileSearch.q = null; return; }
  const q = found[2];
  const mark = slash ? "/" : hash ? "#" : at ? "@" : "~";
  const start = before.length - q.length - 1;
  box.hidden = false;
  if (slash) {
    const items = slashOf(device.replica.get(shown)).filter((one) => one.startsWith(q));
    return items.length ? chipsInto(box, mark, items, start, before) : noneChip(box, t("the command list arrives with the chat's first turn"));
  }
  if (hash) {
    const items = [...device.seats.keys()].filter((one) => one !== shown && one.startsWith(q));
    return items.length ? chipsInto(box, mark, items, start, before) : noneChip(box, t("no other chat to mention"));
  }
  if (tilde) {
    const paint = (list) => {
      const items = list.filter((one) => one.name.startsWith(q.toLowerCase()));
      const hints = Object.fromEntries(list.map((one) => [one.name, one.up ? t("online") : t("away")]));
      return items.length ? chipsInto(box, mark, items.map((one) => one.name), start, before, hints) : noneChip(box, t("nobody on the team by that name"));
    };
    if (Date.now() - people.at < PEOPLE_FRESH_MS) return paint(people.list);
    noneChip(box, t("asking the computer who is on the team…"));
    peopleList().then((list) => { if (!box.hidden && $("typed").value.slice(0, $("typed").selectionStart ?? undefined).endsWith(`~${q}`)) paint(list); }).catch((wrong) => noneChip(box, wrong.message));
    return;
  }
  if (fileSearch.q === q && box.children.length) return;
  fileSearch.q = q;
  noneChip(box, t("searching the chat's directory…"));
  clearTimeout(fileSearch.timer);
  fileSearch.timer = setTimeout(async () => {
    const mac = macOnline();
    if (!mac) return noneChip(box, t("your computer is not listening right now"));
    const seat = device.seats.get(shown);
    try {
      const said = await device.ask(mac.fingerprint, "files", { seat: shown, where: seat?.runnerKind === "pod" ? "cloud" : "local", q }, { timeoutMs: 8000 });
      if (fileSearch.q !== q) return;
      const items = (said.files || []).map((one) => (typeof one === "string" ? one : one?.path || one?.file || "")).filter(Boolean);
      return items.length ? chipsInto(box, mark, items, start, before) : noneChip(box, said.error || t("nothing with that name in the chat's directory"));
    } catch (wrong) { if (fileSearch.q === q) noneChip(box, wrong.message); }
  }, 220);
}

const KEEP_DRAFT_AFTER = 400;

let draftWaiting = null;

let draftKept = { seat: "", text: "", at: 0 };

function sendDraft(seat, text) {
  const at = Date.now();
  draftKept = { seat, text, at };
  device.putDraft(seat, text, at).catch(() => {});
}

function keepDraft(seat, text, { now = false } = {}) {
  if (!seat || seat === BEING_BORN) return;
  clearTimeout(draftWaiting?.timer);
  draftWaiting = null;
  if (draftKept.seat === seat && draftKept.text === text) return;
  if (now) return void sendDraft(seat, text);
  draftWaiting = { seat, timer: setTimeout(() => { draftWaiting = null; sendDraft(seat, text); }, KEEP_DRAFT_AFTER) };
}

function keepShownDraft(options = {}) {
  if (shown) keepDraft(shown, $("typed").value, options);
}

function fillDraft(seat) {
  if (draftWaiting?.seat === seat) return;
  const said = device.replica.get(seat)?.draft || "";
  draftKept = { seat, text: said, at: Number(device.replica.get(seat)?.draftAt) || 0 };
  $("typed").value = said;
  growTyped();
  paintSuggest();
}

function soakDraft(note) {
  if (note.seat !== shown || note.mine || note.text === $("typed").value) return;
  fillDraft(note.seat);
}

function growTyped() {
  const box = $("typed");
  paintBox();
  box.style.height = "auto";
  box.style.height = `${Math.min(168, box.scrollHeight)}px`;
  fitCompose();
}

function swipeBack(el, onDone, underNow = () => "fleet") {
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let live = false;
  let decided = false;
  let below = null;
  let shift = 0;
  let fade = 1;
  el.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    live = touch.clientX <= SWIPE_EDGE && el.classList.contains("on");
    if (!live) return;
    below = $(underNow());
    ({ shift, fade } = UNDER[below.id]);
    decided = false;
    dx = 0;
    startX = touch.clientX;
    startY = touch.clientY;
  }, { passive: true });
  el.addEventListener("touchmove", (event) => {
    if (!live) return;
    const touch = event.touches[0];
    const moveX = touch.clientX - startX;
    const moveY = touch.clientY - startY;
    if (!decided) {
      if (Math.abs(moveX) < 8 && Math.abs(moveY) < 8) return;
      decided = true;
      if (Math.abs(moveY) > Math.abs(moveX) || moveX < 0) { live = false; return; }
      el.classList.add("dragging");
      below.classList.add("dragging");
    }
    dx = Math.max(0, moveX);
    el.style.transform = `translateX(${dx}px)`;
    const share = Math.min(1, dx / el.clientWidth);
    below.style.transform = `translateX(${(share - 1) * shift}%)`;
    below.style.opacity = String(fade + share * (1 - fade));
  }, { passive: true });
  const end = () => {
    if (!live) return;
    live = false;
    el.classList.remove("dragging");
    below.classList.remove("dragging");
    el.style.transform = "";
    below.style.transform = "";
    below.style.opacity = "";
    if (dx > SWIPE_DONE) onDone();
  };
  el.addEventListener("touchend", end, { passive: true });
  el.addEventListener("touchcancel", end, { passive: true });
}

function dragSheet(wrap) {
  const sheet = wrap.querySelector(".sheet");
  const grab = wrap.querySelector(".grab");
  let from = 0;
  let dy = 0;
  let at = 0;
  let live = false;
  grab.addEventListener("pointerdown", (event) => { live = true; from = event.clientY; dy = 0; at = Date.now(); sheet.classList.add("dragging"); grab.setPointerCapture(event.pointerId); });
  grab.addEventListener("pointermove", (event) => {
    if (!live) return;
    dy = event.clientY - from;
    sheet.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`;
  });
  const end = () => {
    if (!live) return;
    live = false;
    sheet.classList.remove("dragging");
    sheet.style.transform = "";
    if (dy > SHEET_DONE || (dy > 24 && dy / (Date.now() - at) > 0.5)) closeSheet(wrap.id);
  };
  grab.addEventListener("pointerup", end);
  grab.addEventListener("pointercancel", end);
  wrap.querySelector(".backdrop").onclick = () => closeSheet(wrap.id);
}

function paintSettings() {
  $("setPerson").textContent = `${device.name} · ${device.person}`;
  $("setHost").textContent = device.host.replace(/\/sync$/, "");
  $("setKey").textContent = device.fingerprint;
  device.checkCode().then((code) => { $("setCheck").textContent = t("code of this device: {code}", { code }); });
  $("setWhy").hidden = streamUp || !device.lastStreamWhy;
  $("setWhy").textContent = streamUp ? "" : device.lastStreamWhy || "";
  $("trialCard").hidden = !trialCall(window);
  $("noticesCard").hidden = inTheApp() && !("Notification" in window);
  $("notify").textContent = !("Notification" in window) ? t("this browser does not give notices") : Notification.permission === "granted" ? t("notices on") : Notification.permission === "denied" ? t("notices blocked by the system") : t("let it tell me");
  $("notify").disabled = !("Notification" in window) || Notification.permission !== "default";
  const on = "Notification" in window && Notification.permission === "granted";
  $("notifyWhen").hidden = !on;
  $("notifyWhy").textContent = !on ? "" : pushArmed === "on" ? t("it rings with the app closed") : pushArmed === "off" ? t("it only rings while this page is open: add the Hive to the home screen") : "";
  $("notifyBoth").classList.toggle("on", wants().done);
  $("notifyAsked").classList.toggle("on", !wants().done);
}

const app = linkApp({ host: window, deviceOf: () => device });

let sendingNow = 0;
const isOn = (id) => $(id).classList.contains("on");

const renewal = createRenewal({
  own: document.querySelector('meta[name="hive-build"]')?.content || "",
  kept: { getItem: (key) => sessionStorage.getItem(key), setItem: (key, value) => sessionStorage.setItem(key, value) },
  onList: () => !shown && isOn("fleet") && ![...PUSHED].some(isOn),
  busy: () => dictation.state !== "idle" || !!pendingBirth || !!born?.failed || sendingNow > 0 || (!!shown && $("typed").value !== (device?.replica.get(shown)?.draft || "")) || [SEAT_BOX, DRAFT_BOX].some(carries) || !!document.querySelector(".sheetWrap.on, .viewer.on") || (isOn("draftScreen") && !!$("draftTyped").value.trim()) || document.activeElement?.matches?.("input, textarea"),
  reload: () => {
    rememberScroll();
    keepShownDraft({ now: true });
    try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify([...scrolled])); } catch {}
    location.reload();
  }
});
document.addEventListener("pointerdown", () => renewal.touched(), { passive: true, capture: true });

async function startOver() {
  await store.clear();
  offers.forget();
  await unsent.load();
  keepMission("");
  device = null;
  tellRecents([]);
}

const bringsShared = (params) => params.has("share") || params.get("new") === "share";
const startsNew = (params) => params.has("new") || params.has("share");
const seatInFront = (id) => shown === id && isOn("seatScreen") && !seatCovered();

function catchUpSeat(id) {
  closeSheets();
  closeViewer();
  paintThread();
  paintKids();
  if ($("typed").value === draftKept.text) fillDraft(id);
}

function openWhenItComes(id) {
  const once = device.listen((note) => { if ((note.kind === "seat" || note.kind === "caught-up") && device.seats.has(id) && !shown) { openSeat(id); once(); } });
}

function enter(params, shared) {
  const wanted = params.get("open");
  const seat = device.seats.get(wanted);
  if (seat && !(params.has("share") && seat.closedAt)) {
    if (seatInFront(wanted)) catchUpSeat(wanted);
    else withoutMotion(() => openSeat(wanted));
    if (params.get("view") === "board" && cellOn()) openBoard(wanted);
    if (shared) landGift(shared, SEAT_BOX);
    return;
  }
  if (startsNew(params)) {
    if (whereAmI().screen === "draft") { paintDraft(); bringOffers(); }
    else withoutMotion(openDraft);
    if (params.get("new") === "voice" && canListen()) $(DRAFT_BOX.talk).click();
    if (shared) landGift(shared, DRAFT_BOX);
    return;
  }
  if (!wanted) return;
  if (shown === wanted) { shown = ""; history.back(); }
  openWhenItComes(wanted);
}

async function boot() {
  const params = new URLSearchParams(location.search);
  if (params.get("forget")) await startOver();
  if (device?.paired && params.get("code") && await device.sync().then(() => false, leftOut)) await startOver();
  if (!device && params.get("code")) {
    device = await Device.create({ name: params.get("name") || "iPhone", store });
    try { await device.pair(HOST, params.get("code")); history.replaceState(null, "", location.pathname); }
    catch (wrong) { $("pairWhy").textContent = wrong.message; $("code").value = params.get("code"); device = null; }
  }
  if (!device?.paired) { show("pair"); return; }
  $("draftTyped").value = missionKept();
  device.onPageBuild = (build) => renewal.heard(build);
  history.replaceState({ screen: "fleet" }, "", location.pathname);
  const wanted = params.get("open");
  const shared = bringsShared(params) ? awaitGift(wanted ? SEAT_BOX : DRAFT_BOX, filesOnTheWay(params)) : null;
  if (device.replica.get(wanted)?.events.length) withoutMotion(() => openSeat(wanted));
  else if (!wanted && startsNew(params)) withoutMotion(openDraft);
  else show("fleet");
  paintFleet();
  try { await device.sync(); }
  catch (wrong) {
    console.log("sync failed:", wrong.message);
    if (leftOut(wrong)) { dropGift(); shown = ""; $("pairWhy").textContent = t("this device was taken out of the Hive on the computer"); show("pair"); return; }
  }
  synced = true;
  paintFleet();
  enter(params, shared);
  attach();
  armNotices();
}

$("pairForm").onsubmit = async (event) => {
  event.preventDefault();
  $("pairBtn").disabled = true;
  try {
    if (device?.paired) await startOver();
    device = await Device.create({ name: $("name").value.trim() || "iPhone", store });
    await device.pair(HOST, $("code").value.trim());
    device.onPageBuild = (build) => renewal.heard(build);
    history.replaceState({ screen: "fleet" }, "", location.pathname);
    show("fleet");
    paintFleet();
    await device.sync();
    synced = true;
    paintFleet();
    attach();
  } catch (wrong) { $("pairWhy").textContent = wrong.message; device = null; }
  finally { $("pairBtn").disabled = false; }
};

$("back").onclick = goBack;
$("settingsBack").onclick = goBack;
$("boardBack").onclick = goBack;
$("othersBack").onclick = goBack;
$("offScreen").onclick = openOthers;
$("seatBoard").onclick = () => { tap(); openBoard(shown); };
$("draftBack").onclick = goBack;
$("pageBack").onclick = goBack;
$("fileBack").onclick = goBack;
$("fileShare").onclick = handOver;
const TRIAL_SAID = {
  rings: "it rings in a moment. You can lock the screen.",
  deaf: "it rings in a moment, but the app cannot hear you. Allow the microphone and speech in the settings of the phone.",
  failed: "the call did not go out. Try again."
};
$("trialCall").onclick = async () => {
  $("trialCall").disabled = true;
  $("trialSaid").textContent = "";
  $("trialSaid").textContent = t(TRIAL_SAID[await ringForTrial(window)]);
  $("trialCall").disabled = false;
};
addEventListener(TRIAL_CALL_EVENT, () => { if (isOn("settingsScreen")) paintSettings(); });
$("face").onclick = () => { paintSettings(); land({ screen: "settings" }); show("settingsScreen"); };
$("notify").onclick = async () => { try { await Notification.requestPermission(); } catch {} paintSettings(); armNotices(); };
$("notifyBoth").onclick = () => { keepWants({ needs: true, done: true }); paintSettings(); armNotices(); };
$("notifyAsked").onclick = () => { keepWants({ needs: true, done: false }); paintSettings(); armNotices(); };
$("forget").onclick = async () => {
  if (!window.confirm(t("erase the keys and the chats from this device?"))) return;
  device?.stream?.stop();
  await store.clear();
  keepMission("");
  location.replace(location.pathname);
};

const UNDER_NOW = { boardScreen: () => "seatScreen", fileScreen: () => "seatScreen", seatScreen: () => underSeat() || "fleet" };
if (!systemSwipesBack(navigator)) for (const id of PUSHED) swipeBack($(id), goBack, UNDER_NOW[id]);

$("newChat").onclick = newChat;
const voiceButton = (part) => $("voicing").querySelector(`[data-part="${part}"]`);
voiceButton("drop").onclick = () => { tap(); dropVoice(); };
voiceButton("type").onclick = () => { tap(); typeInstead(); };
voiceButton("again").onclick = () => { tap(); dictation.again(); };
voiceButton("ok").onclick = () => { tap(); dictation.finish(); };
$("pillModel").onclick = () => pickForSeat("model");
$("pillEffort").onclick = () => pickForSeat("effort");
$("pillAccount").onclick = () => pickForSeat("account");
$("draftModel").onclick = () => pickForDraft("model");
$("draftAccount").onclick = () => pickForDraft("account");
$("draftRepo").onclick = () => pickForDraft("repo");
for (const wrap of document.querySelectorAll(".sheetWrap")) dragSheet(wrap);
for (const one of document.querySelectorAll(".compose .box")) one.addEventListener("mousedown", (event) => { if (event.target.closest("button")) event.preventDefault(); });
$("seatKids").onclick = () => { tap(); openKids(); };
$("seatHead").onclick = openAbout;
$("seatMore").onclick = openAbout;
$("viewerClose").onclick = closeViewer;
$("viewerStage").onclick = (event) => { if (event.target === $("viewerImg")) $("viewerStage").classList.toggle("near"); else closeViewer(); };
document.addEventListener("keydown", (event) => { if (event.key !== "Escape") return; if (voicing.on) dropVoice(); closeSheets(); closeViewer(); });
$("fleetScroll").addEventListener("scroll", () => {
  const at = $("fleetScroll").scrollTop;
  $("fleet").classList.toggle("lifted", at > 34);
  $("fleet").style.setProperty("--up", String(Math.min(33, Math.max(0, at))));
  $("fleet").style.setProperty("--lift", String(Math.min(1, Math.max(0, at / 260)).toFixed(2)));
}, { passive: true });
$("find").oninput = () => { asked = $("find").value; $("findClear").hidden = !asked; $("fleetScroll").scrollTop = 0; paintFleet(); };
$("find").onkeydown = (event) => { if (event.key === "Enter") $("find").blur(); };
$("findClear").onclick = () => { $("find").value = ""; $("find").oninput(); };
$("whereMac").onclick = () => { whereWanted = "local"; paintDraft(); warmTheMac(); };
$("whereCloud").onclick = () => { whereWanted = "cloud"; paintDraft(); warmTheMac(); };
function fitMission() {
  const box = $("draftTyped");
  box.style.height = "auto";
  const line = parseFloat(getComputedStyle(box).lineHeight) || 24;
  const most = cellOn() ? Math.floor(((window.visualViewport?.height || innerHeight) * 0.42) / line) * line : 168;
  box.style.height = `${Math.min(most, box.scrollHeight)}px`;
  if (box.selectionEnd === box.value.length) box.scrollTop = box.scrollHeight;
}

$("draftTyped").oninput = () => {
  fitMission();
  paintBox();
  if (missionKept()) keepMission($("draftTyped").value);
};
$("draftTyped").onkeydown = (event) => { if (event.key === "Enter" && !event.shiftKey && !/Mobi|Android|iPhone/i.test(navigator.userAgent)) { event.preventDefault(); $("draftCompose").requestSubmit(); } };
$("draftCompose").onsubmit = async (event) => {
  event.preventDefault();
  const prompt = $("draftTyped").value.trim();
  const sending = [...DRAFT_BOX.pictures];
  const files = [...DRAFT_BOX.files];
  if ((!prompt && !sending.length && !files.length) || pendingBirth) return;
  pendingBirth = { asking: true };
  $("draftSend").disabled = true;
  $("draftTyped").disabled = true;
  tap();
  showBeingBorn(prompt, sending, files);
  keepMission(prompt);
  try {
    await lookForTheMac();
    const mac = macOnline();
    if (!mac) throw new Error("your computer is not listening right now", { cause: "asleep" });
    const mission = { prompt, where: whereWanted, agent: draftAgent(offers.data) };
    if (draftPick.model) mission.model = draftPick.model;
    if (whereWanted === "local" && draftPick.account) mission.account = draftPick.account;
    if (whereWanted === "cloud" && draftPick.repo) mission.repo = draftPick.repo;
    if (sending.length) mission.pictures = await Promise.all(sending.map((one) => sendAhead(mac, one)));
    if (files.length) mission.attachments = await sendFilesAhead(mac, files);
    const asked = await device.askBirth(mac.fingerprint, mission);
    warmed = "";
    pendingBirth = { id: asked.id, at: Date.now() };
    if (born) born.birth = asked.id;
    $("draftTyped").value = "";
    $("draftTyped").style.height = "auto";
    DRAFT_BOX.pictures = DRAFT_BOX.pictures.filter((one) => !sending.includes(one));
    DRAFT_BOX.files = DRAFT_BOX.files.filter((one) => !files.includes(one));
    paintTray(DRAFT_BOX);
    pendingBirth.timer = setTimeout(() => {
      if (!pendingBirth || pendingBirth.id !== asked.id) return;
      restDraft();
      if (born) born.slow = true;
      if (shown === BEING_BORN) paintThread();
    }, BIRTH_WAIT_MS);
  } catch (wrong) {
    giveUpBirth(wrong);
  }
};

for (const box of [SEAT_BOX, DRAFT_BOX]) wireVoice(box);
$("pick").onchange = async () => { await addPictures(SEAT_BOX, $("pick").files); $("pick").value = ""; };
$("draftFiles").onchange = async () => { await addPictures(DRAFT_BOX, $("draftFiles").files); $("draftFiles").value = ""; };
$("typed").addEventListener("paste", picturesPasted(SEAT_BOX));
$("draftTyped").addEventListener("paste", picturesPasted(DRAFT_BOX));
$("typed").oninput = () => { growTyped(); paintSuggest(); keepShownDraft(); };
$("typed").onblur = () => keepShownDraft({ now: true });
$("typed").onclick = paintSuggest;
$("typed").onkeyup = (event) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) paintSuggest(); };
$("typed").onkeydown = (event) => { if (event.key === "Enter" && !event.shiftKey && !/Mobi|Android|iPhone/i.test(navigator.userAgent)) { event.preventDefault(); $("compose").requestSubmit(); } };
$("thread").addEventListener("scroll", followScroll, { passive: true });
$("thread").addEventListener("touchstart", () => handOn(60000), { passive: true });
$("thread").addEventListener("touchend", () => handOn(1500), { passive: true });
$("thread").addEventListener("touchcancel", () => handOn(1500), { passive: true });
$("thread").addEventListener("wheel", () => handOn(600), { passive: true });
$("thread").addEventListener("click", (event) => {
  if (!cellOn() || event.target.closest("a, button, summary, input, .pic, .qcard, .wall, .pagebub") || String(getSelection())) return;
  const on = event.target.closest(".said, .mine, .them");
  for (const one of $("thread").querySelectorAll(".picked:not(.opt)")) if (one !== on) one.classList.remove("picked");
  on?.classList.toggle("picked");
});
whenHeld($("thread"), {
  find: (target) => {
    if (!holdIsOurs() || lift.on || target.closest("a, button, summary, input, .pic, .qcard, .wall, .pagebub")) return null;
    const on = target.closest(".said, .mine, .them");
    return saidIn(on) ? on : null;
  },
  start: liftMessage,
  move: (on, at) => lift.over(at),
  end: (on, at, { lost }) => (lost ? lift.close() : lift.drop(at))
});
let pulledFrom = 0;
$("thread").addEventListener("touchstart", (event) => { pulledFrom = event.touches[0].clientY; }, { passive: true });
$("thread").addEventListener("touchmove", (event) => {
  if (document.activeElement === $("typed") && event.touches[0].clientY - pulledFrom > PULL_HIDES_KEYBOARD) $("typed").blur();
}, { passive: true });
$("dropReply").onclick = () => { tap(); replyTo(""); };
$("toBottom").onclick = () => { stick = true; $("thread").scrollTo({ top: $("thread").scrollHeight, behavior: "smooth" }); };
new ResizeObserver(fitCompose).observe($("thread"), { box: "border-box" });

$("stop").onclick = async () => {
  if (!shown) return;
  try { await device.intend(shown, { type: "interrupt" }); paintThread(); toast(t("asked the chat to stop")); } catch (wrong) { sayWrong(wrong); }
};

const PULL_HIDES_KEYBOARD = 24;
let replying = "";

function replyTo(quote) {
  replying = quote;
  $("replying").hidden = !quote;
  $("replying").firstElementChild.textContent = quote;
  paintBox();
  fitCompose();
}

const saidIn = (el) => el?.querySelector(":scope > .foot")?.words || "";
const speaker = window.speechSynthesis;
const hush = () => speaker?.cancel();

function readAloud(words) {
  hush();
  const saying = new SpeechSynthesisUtterance(plainOf(words));
  saying.lang = tongueOf(words, locale());
  const voice = speaker.getVoices().find((one) => one.lang.replace("_", "-") === saying.lang);
  if (voice) saying.voice = voice;
  speaker.speak(saying);
}

function roomAround(screen) {
  const bar = screen.querySelector(".bar");
  return { top: bar.offsetTop + bar.offsetHeight, foot: Number.parseFloat(getComputedStyle($("lift")).paddingBottom) || 0 };
}

const lift = createLift({ box: $("lift"), t, raised, feel, still: () => noMotion.matches });

function liftMessage(el) {
  const words = saidIn(el);
  const source = el.querySelector(":scope > .bub") || el;
  const card = source.cloneNode(true);
  for (const one of card.querySelectorAll(":scope > .foot, :scope > .quick, .bmarks")) one.remove();
  for (const one of card.querySelectorAll("[id]")) one.removeAttribute("id");
  card.classList.add("lcard");
  feel("hold");
  lift.show({
    card,
    source,
    pad: source === el ? { x: 12, y: 10 } : undefined,
    end: el.classList.contains("mine"),
    ...roomAround($("seatScreen")),
    label: t("what to do with this message"),
    rows: [
      { label: "reply to this", icon: IC_REPLY, run: () => { replyTo(quoteOf(words)); $("typed").focus({ preventScroll: true }); } },
      { label: "copy", icon: IC_COPY, run: () => copyOut(words) },
      ...(!speaker ? [] : speaker.speaking ? [{ label: "stop reading", icon: IC_SOUND, run: hush }] : [{ label: "listen", icon: IC_SOUND, run: () => readAloud(words) }])
    ]
  });
}

window.addEventListener("pagehide", hush);

const PEEK_SAYS = 3;
const PEEK_LONGEST = 220;

const saidInPeek = (value) => slackOf(value)?.text ?? (value.type === "user" ? splitQuote(typedIn(value)).text : namesOnly(value.text, value.pictures));

function lastSaid(held) {
  return (held?.events || [])
    .filter((one) => !one.locked && ["assistant", "user"].includes(one.value?.type) && !isSpent(one.value) && !notMine(one.value))
    .slice(-PEEK_SAYS)
    .map(({ value }) => ({ mine: value.type === "user" && !slackOf(value), text: quoteOf(saidInPeek(value), PEEK_LONGEST) || t("picture") }));
}

function peekOf({ seat, held, state, summary }) {
  const card = document.createElement("div");
  card.className = "lcard peek";
  card.innerHTML = `<div class="top"><span class="mark st-${state}"></span><span class="t"></span><span class="when"></span></div><div class="says"></div>`;
  card.querySelector(".t").textContent = held?.title || seat.id;
  card.querySelector(".when").textContent = stampOf(summary.at);
  const said = lastSaid(held);
  card.querySelector(".says").replaceChildren(...(said.length ? said : [{ none: true, text: raised(t("nothing said here yet")) }]).map(({ mine, none, text }) => Object.assign(document.createElement("p"), { className: none ? "none" : mine ? "me" : "", textContent: text })));
  return card;
}

const carry = createCarry({
  box: $("carry"),
  target: $("offScreen"),
  feel,
  still: () => noMotion.matches,
  says: (over) => raised(t(over ? "let go to take it off screen" : "drag it down here to take it off screen"))
});

const rowItem = (el) => fleetRows().find((one) => one.seat.id === el.dataset.seat);

const ORDER_ROWS = {
  hide: { label: "take off screen", icon: IC_UNSEEN },
  show: { label: "put back on screen", icon: IC_SEEN },
  archive: { label: "archive", icon: IC_ARCHIVE },
  close: { label: "close chat", icon: IC_SHUT, danger: true }
};

function liftChat(el, item) {
  const id = item.seat.id;
  const row = (act) => ({ ...ORDER_ROWS[act], run: () => order(id, act) });
  const closing = [{ label: item.state === "working" ? "stop it and close" : "close it now", icon: IC_SHUT, danger: true, run: () => order(id, "close") }, { label: "keep it open" }];
  const card = peekOf(item);
  card.onclick = () => { lift.close(); openSeat(id); };
  rowsHeld = true;
  lift.show({
    card,
    source: el,
    pad: { x: -16, y: 0 },
    ...roomAround(el.closest(".screen")),
    label: t("what to do with this chat"),
    gone: letRowsGo,
    rows: [{ label: "open", icon: IC_OPEN, run: () => openSeat(id) }, ...ordersFor(item).map((act) => (act === "close" ? { ...ORDER_ROWS.close, then: closing } : row(act)))]
  });
}

function holdChat(el, from) {
  const item = rowItem(el);
  if (!item) return;
  feel("hold");
  if (!ordersFor(item).includes("hide") || !el.closest("#fleet")) return liftChat(el, item);
  rowsHeld = true;
  carry.take(el, from);
  paintOffScreen(othersOf(fleetRows()));
}

function dropChat(el, at, lost) {
  if (!carry.on) return lost ? lift.close() : lift.drop(at);
  const item = rowItem(el);
  carry.drop({
    lost: lost || !item,
    onStill: () => liftChat(el, item),
    onBack: letRowsGo,
    onIn: () => { feel("done"); rowsHeld = false; order(item.seat.id, "hide"); }
  });
}

for (const id of ["fleetScroll", "othersScroll"]) whenHeld($(id), {
  find: (target) => (holdIsOurs() && !lift.on && !carry.on ? target.closest(".row") : null),
  start: holdChat,
  move: (el, at) => (carry.on ? carry.move(at) : lift.over(at)),
  end: (el, at, { lost }) => dropChat(el, at, lost)
});

$("compose").onsubmit = async (event) => {
  event.preventDefault();
  const typed = $("typed").value.trim();
  if ((!typed && !SEAT_BOX.pictures.length && !SEAT_BOX.files.length) || !shown) return;
  if (shown === BEING_BORN) { born.next = true; $("send").disabled = true; return; }
  const text = withQuote(replying, typed);
  replyTo("");
  const seat = shown;
  const sending = SEAT_BOX.pictures;
  const files = SEAT_BOX.files;
  SEAT_BOX.pictures = [];
  SEAT_BOX.files = [];
  $("typed").value = "";
  $("typed").style.height = "auto";
  keepDraft(shown, "", { now: true });
  paintTray(SEAT_BOX);
  paintSuggest();
  $("send").disabled = true;
  sendingNow += 1;
  tap();
  try { await sayTo(seat, text, sending, files); }
  finally { sendingNow -= 1; $("send").disabled = false; fitCompose(); paintBox(); }
};

async function checkFilesArrive(seat) {
  if (seat?.runnerKind !== "mac") return;
  const computer = computerOf(seat);
  if (!computer) throw new Error("your computer is not listening right now");
  const said = await device.ask(computer.fingerprint, "attachment", { check: true }, { timeoutMs: FILES_CHECK_MS }).catch((wrong) => {
    if (/does not answer that|came in empty/.test(wrong.message)) return null;
    throw wrong;
  });
  if (!said?.chats) throw new Error(OLD_FOR_FILES);
}

async function posterFor(seat, file) {
  const poster = await readyPoster(file)?.job;
  if (!poster) return {};
  const id = await device.putBlob(seat, poster.bytes);
  pictures.seed(seat, id, previewOf(poster));
  return { poster: { id, w: poster.w, h: poster.h } };
}

async function putFiles(seat, files) {
  if (!files.length) return [];
  await checkFilesArrive(device.seats.get(seat));
  const sent = [];
  for (const file of files) {
    const pieces = [];
    for (let from = 0; from < file.size; from += FILE_PIECE_BYTES) pieces.push(await device.putBlob(seat, new Uint8Array(await file.slice(from, from + FILE_PIECE_BYTES).arrayBuffer())));
    rememberFilm(sentKeyOf({ pieces }), file);
    sent.push({ name: file.name, size: file.size, pieces, ...(await posterFor(seat, file)) });
  }
  return sent;
}

async function deliver(seat, { text, pictures: sending = [], files = [] }) {
  const papers = await putFiles(seat, files);
  const images = [];
  for (const one of sending) images.push({ id: await device.putBlob(seat, one.bytes), mime: "image/jpeg", w: one.w, h: one.h });
  sending.forEach((one, at) => pictures.seed(seat, images[at].id, one.preview || previewOf(one)));
  return device.intend(seat, { type: "say", text, ...(images.length ? { images } : {}), ...(papers.length ? { files: papers } : {}) });
}

const wentOut = new Set();
let sendingWaits = false;

function showItWent(seat, said) {
  const key = `${seat}/${said?.n}`;
  wentOut.add(key);
  setTimeout(() => { wentOut.delete(key); if (shown === seat) paintThread(); }, BACK_FOR_MS);
}

async function sendWhatWaited() {
  if (sendingWaits) return;
  sendingWaits = true;
  try {
    for (const { seat, one } of unsent.waiting()) {
      if (!device.seats.has(seat)) continue;
      if (alreadyArrived(device.replica.get(seat), one)) unsent.take(seat, one.id);
      else await unsent.again(seat, one.id, async (kept) => showItWent(seat, await deliver(seat, kept)));
      if (shown === seat) paintThread();
      if (net.lost) return;
    }
  } finally { sendingWaits = false; }
}

const previewOf = (one) => URL.createObjectURL(new Blob([one.bytes], { type: "image/jpeg" }));

function showGoing(seat, one) {
  goingOut.set(seat, [...(goingOut.get(seat) || []), one]);
  if (shown !== seat) return;
  stick = true;
  paintThread();
  toTheEnd();
}

async function sayTo(seat, text, sending = [], files = []) {
  const going = { id: pageId(), text, pictures: sending, files, at: Date.now(), going: true };
  if (sending.length || files.length) showGoing(seat, going);
  try {
    if (net.lost) throw new Error("failed to fetch");
    await deliver(seat, { text, pictures: sending, files });
  } catch (wrong) {
    const waits = cellOn() && lostNetwork(wrong.message);
    if (!waits) feel("wrong");
    unsent.add(seat, { id: pageId(), text, pictures: sending, files, error: wrong.message, waits });
    for (const one of sending) URL.revokeObjectURL(one.preview);
  } finally {
    goingOut.set(seat, (goingOut.get(seat) || []).filter((one) => one !== going));
  }
  if (shown !== seat) return;
  stick = true;
  paintThread();
  toTheEnd();
}

const goOn = () => { tap(); return sayTo(shown, raised(t("go on from where you stopped"))); };

async function sendAgain(id) {
  const seat = shown;
  tap();
  const going = unsent.again(seat, id, (one) => deliver(seat, one));
  paintThread();
  await going;
  if (shown === seat) paintThread();
}

async function askAgain(row) {
  const seat = shown;
  tap();
  try { await device.intend(seat, { ...row.intent, again: row.seq }); }
  catch (wrong) { toast(raised(t(lostNetwork(wrong.message) ? "did not arrive" : wrong.message))); }
  if (shown === seat) paintThread();
}

function backToTheBox(id) {
  const one = unsent.take(shown, id);
  if (!one) return;
  $("typed").value = [one.text, $("typed").value.trim()].filter(Boolean).join("\n\n");
  const room = PICTURES_CEILING - SEAT_BOX.pictures.length;
  SEAT_BOX.pictures.push(...one.pictures.slice(0, room).map((kept) => ({ ...kept, preview: previewOf(kept) })));
  SEAT_BOX.files.push(...filesOf(one).slice(0, FILES_CEILING - SEAT_BOX.files.length));
  paintTray(SEAT_BOX);
  growTyped();
  keepShownDraft({ now: true });
  paintThread();
  $("typed").focus({ preventScroll: true });
}

$("peekBtn").onclick = async () => {
  const peek = $("peek");
  if (peek.classList.contains("on")) { peek.classList.remove("on"); return; }
  try {
    const held = await device.call("GET", `/peek/${encodeURIComponent(shown)}`);
    const last = held.events.at(-1);
    peek.textContent = `${t("what the hive keeps of this chat:")}\n${t("title")}  ${JSON.stringify(held.seat.title).slice(0, 100)}…\n${t("keys")}  ${Object.keys(held.seat.keys).join(", ")} ${t("(wrapped per device)")}\n${t("{n} events, the last one:", { n: held.events.length })}\n${JSON.stringify(last, null, 1)}`;
  } catch (wrong) { peek.textContent = wrong.message; }
  peek.classList.add("on");
};

const keyboard = window.visualViewport ? createKeyboard({
  ...createHeights({
    read: () => { try { return JSON.parse(localStorage.getItem(KEYBOARD_KEY) || "{}"); } catch { return {}; } },
    write: (tall) => { try { localStorage.setItem(KEYBOARD_KEY, JSON.stringify(tall)); } catch {} },
    field: () => document.activeElement?.id || ""
  }),
  measure: () => { const view = window.visualViewport; return { full: document.documentElement.clientHeight, height: view.height, top: view.offsetTop, scale: view.scale }; },
  onRoom: ({ typing, height, top }) => {
    const root = document.documentElement;
    root.classList.toggle("typing", typing);
    root.style.setProperty("--view-h", typing ? `${height}px` : "100%");
    root.style.setProperty("--view-top", `${top}px`);
    if (cellOn() && $("draftScreen").classList.contains("on")) fitMission();
  }
}) : null;
if (keyboard) {
  window.visualViewport.addEventListener("resize", keyboard.fit);
  window.visualViewport.addEventListener("scroll", keyboard.fit);
  const settle = () => setTimeout(keyboard.fit, SETTLES_MS + 50);
  document.addEventListener("focusin", (event) => { if (isField(event.target) && keyboard.comes()) settle(); });
  document.addEventListener("focusout", () => queueMicrotask(() => { if (!isField(document.activeElement) && keyboard.leaves()) settle(); }));
}
$("typed").addEventListener("focus", readyTheModels);
if (keyboard && systemSwipesBack(navigator)) {
  const spot = ({ clientX, clientY }) => ({ x: clientX, y: clientY, at: Date.now() });
  let down = null;
  document.addEventListener("touchstart", (event) => { down = event.touches.length === 1 && fieldAt(event.target) ? spot(event.touches[0]) : null; }, { passive: true });
  document.addEventListener("touchend", (event) => {
    const field = down && fieldAt(event.target);
    if (!field || !event.cancelable || !isTap(down, spot(event.changedTouches[0]))) return;
    const active = document.activeElement === field;
    if (!keyboard.asks(field, active)) return;
    event.preventDefault();
    if (active) field.blur();
    field.focus({ preventScroll: true });
  }, { passive: false });
}
new ResizeObserver(fitCompose).observe($("compose"));

const cameBack = () => {
  if (!device?.paired) return;
  renewal.cameBack();
  net.woke();
  device.wake();
  device.sync().then(() => { paintFleet(); paintThread(); bringFailedPictures(); }).catch(() => {});
};
navigator.serviceWorker?.addEventListener("message", (event) => { if (event.data?.open && device?.seats.has(event.data.open)) openSeat(event.data.open); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") return cameBack(); keepShownDraft({ now: true }); if (dictation.state === "hearing") dictation.finish(); });
window.addEventListener("online", cameBack);
window.addEventListener("offline", () => { if (device?.paired) device.wake(); net.woke(); });
const TRYING_MS = 1600;
$("tryNow").onclick = () => {
  tap();
  $("tryNow").disabled = true;
  $("tryNow").textContent = t("trying…");
  setTimeout(() => { $("tryNow").disabled = false; $("tryNow").textContent = t("try now"); }, TRYING_MS);
  cameBack();
};
window.addEventListener("pageshow", (event) => { if (event.persisted) cameBack(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/phone/sw.js", { scope: "/phone/" }).then(() => armNotices()).catch(() => {});
boot();
