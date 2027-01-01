# What the server sees

It depends on where the chat runs.

**A chat that runs on your computer.** The server cannot open it. The chat has a
key of its own, made on the computer. Every line, picture, title and answer goes
to the server sealed with that key, in a numbered log the server keeps, orders
and delivers. The computer wraps the key only for itself and for the devices you
allowed on it, and it keeps that list on its own disk. The server cannot add a
device to it: a device you did not allow waits, and so does a device whose keys
changed.

The server still sees what it needs to deliver:

- a number for the chat, with no meaning, which computer runs it and which devices
  read it;
- when each line arrived and how big it is, when the chat closed, and that a
  notice rang;
- the name you gave each device, its public keys and when it is online.

A chat that was already open before your server and your computer had this
version keeps its short name there. The name leaves with it, a week after you
close the chat.

The server cannot type into it either. It can ask this computer to open a new
chat, which is how a cloud chat hands work to the computer, and the computer only
accepts that while **my other computers** is on. It starts off.

**A chat that runs in the cloud.** It runs on the server, so the server has the
conversation, as any machine has the work it runs. Whoever administers that
machine can read it.

**A chat you read in the T3 Code app.** The server opens it for that app.

**The cards you share with your team.** They do not go through the sealed log.
While **share my fleet** is on, the title, the state and the summary of your
chats go to your server and to the servers of your team as plain text. Turn it
off and they stop.

One limit stays. The phone page is a web page, and the server is what serves it.
The code that opens the chats on the phone comes from there each time it updates,
so you trust whoever publishes the Hive's code and whoever can change the files
on your server. For a chat nobody else may ever read, keep **my phone** off on
that computer: then nothing of its chats travels.

A phone that was offline resumes from the last number it had and misses nothing;
two phones read the same log.

## Coming from an earlier version

Earlier versions also gave the key of the computer's chats to the server. When
the computer and the server are both up to date, the computer makes a new key for
each of those chats, seals again what the server had stored, and the old keys
leave the server. The phones keep their history. A copy of the server's disk made
before that still holds the old keys, so delete the copies you do not need.

The devices that were on the list at that moment stay allowed, so no phone pairs
again. Open **who gets in** once and revoke what you do not recognise.
