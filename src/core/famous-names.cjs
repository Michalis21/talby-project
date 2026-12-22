'use strict';
// Names people ask to play, and a speech recogniser turns into everyday words: "Coldplay" comes back as "coldly",
// "cold day" or "code lay". After "play" or "put on", a word that sounds almost exactly like one of these is that name.
// Only names of two syllables or more are listed: short ones ("U2", "Sia", "Queen") sound like too many real words.
const {closest,startsAlike,alike}=require('./sounds-like.cjs');
const NAMES=['Coldplay','Taylor Swift','Ed Sheeran','Drake and Future','Billie Eilish','Ariana Grande','Dua Lipa','Bruno Mars','The Weeknd','Rihanna','Beyoncé','Justin Bieber',
  'Lady Gaga','Kendrick Lamar','Eminem','Imagine Dragons','Maroon 5','Harry Styles','Olivia Rodrigo','Sabrina Carpenter','Post Malone','Travis Scott','Bad Bunny','Shakira',
  'Michael Jackson','The Beatles','Pink Floyd','Led Zeppelin','Metallica','Nirvana','Radiohead','Linkin Park','Arctic Monkeys','Red Hot Chili Peppers','Guns N’ Roses','Fleetwood Mac',
  'David Bowie','Elton John','Bob Marley','Frank Sinatra','Whitney Houston','Mariah Carey','Celine Dion','Madonna','Britney Spears','Katy Perry','Selena Gomez','Miley Cyrus',
  'Lana Del Rey','Charli XCX','Chappell Roan','Tyler, the Creator','Kanye West','Snoop Dogg','Nicki Minaj','Cardi B','Doja Cat','Megan Thee Stallion','Calvin Harris','David Guetta',
  'Avicii','Daft Punk','The Chainsmokers','Marshmello','Hans Zimmer','Ludovico Einaudi','Beethoven','Mozart','Vivaldi','Tchaikovsky','Blackpink','Foo Fighters','Green Day','Pearl Jam',
  'Depeche Mode','The Rolling Stones','Bon Jovi','Aerosmith','Black Sabbath','Iron Maiden','Tame Impala','Gorillaz','Hozier','Lewis Capaldi','Sam Smith','Shawn Mendes','Ellie Goulding',
  'Florence and the Machine','Mumford and Sons','Twenty One Pilots','Panic at the Disco','Fall Out Boy','My Chemical Romance','OneRepublic','Backstreet Boys','Spice Girls','One Direction','Karol G','Rosalía','Burna Boy','Wizkid','Arijit Singh','A. R. Rahman'];
const ASK=/^(.*?\b(?:play|put on|listen to) )((?:the )?[\p{L}&’' -]{3,40}?)((?: (?:on|in|from) (?:spotify|youtube(?: music)?|apple music|deezer|tidal))?[.!?]?)$/iu;
// What recognisers really wrote for these names, too far off to match by sound alone.
const HEARD=[[/^(?:coldl[ae]?y|goldly|(?:cold|cool|pleak old|old) ?(?:rail|play)|cold ?(?:day|way|lay|place|plate|blade)|(?:code|gold|old) ?(?:lay|play))$/i,'Coldplay'],[/^m ?(?:&|and|n) ?m'?s?$/i,'Eminem'],
  [/^(?:dual|duel|do a|dua) ?(?:leaper|leper|lipper|leap a|lip a)$/i,'Dua Lipa'],[/^(?:beyond|be on|bay on) ?(?:say|se|c)$/i,'Beyoncé'],[/^post (?:my|ma|me) ?(?:loan|lone|alone)$/i,'Post Malone']];
// Things to play that are not a name.
const PLAIN=/\b(?:music|songs?|tracks?|album|playlist|videos?|movies?|films?|shows?|podcasts?|radio|games?|by|some|something|anything|it|that|this|next|previous|again|my|jazz|rock|pop|classical)\b/i;
function famousName(text){
  const m=ASK.exec(text);if(!m)return text;
  const heard=m[2].trim(),said=HEARD.find(([re])=>re.test(heard));if(said)return m[1]+said[1]+m[3];
  if(PLAIN.test(heard))return text;
  if(NAMES.some(n=>n.toLowerCase()===heard.toLowerCase()))return text;
  const found=closest(heard,NAMES,{least:0.8,lead:0.06});
  return found&&startsAlike(heard,found.name)&&alike(heard,found.name)>=0.8?m[1]+found.name+m[3]:text;
}
module.exports={famousName,NAMES};
