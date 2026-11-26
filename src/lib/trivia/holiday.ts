import type { StarterQuestion } from "@/lib/trivia/pool";

// Holiday trivia pool for category-based trivia-only games. Categories match the
// labels a host picks ("Bible", "Christmas Movies", "Christmas Songs"); topic is
// the same (no sub-topics). Used by generateTriviaPool to seed a reviewable bank.
export const HOLIDAY_POOL: StarterQuestion[] = [
  // ===================== BIBLE (Nativity) =====================
  { category: "Bible", topic: "Bible", prompt: "In which town was Jesus born?", answer: "Bethlehem", variants: ["Bethlehem"] },
  { category: "Bible", topic: "Bible", prompt: "Which angel told Mary she would give birth to Jesus?", answer: "Gabriel", variants: ["Gabriel", "the angel Gabriel"] },
  { category: "Bible", topic: "Bible", prompt: "What was the name of Mary's husband, a carpenter?", answer: "Joseph", variants: ["Joseph"] },
  { category: "Bible", topic: "Bible", prompt: "What three gifts did the Magi bring to Jesus?", answer: "Gold, frankincense, and myrrh", variants: ["gold frankincense and myrrh", "gold, frankincense and myrrh"] },
  { category: "Bible", topic: "Bible", prompt: "In what kind of feeding trough was the baby Jesus laid?", answer: "A manger", variants: ["manger"] },
  { category: "Bible", topic: "Bible", prompt: "The Magi followed what in the sky to find Jesus?", answer: "A star", variants: ["a star", "the star", "star of Bethlehem"] },
  { category: "Bible", topic: "Bible", prompt: "To which group of workers did the angels first announce Jesus's birth?", answer: "Shepherds", variants: ["the shepherds", "shepherds"] },
  { category: "Bible", topic: "Bible", prompt: "Which king ordered the killing of infant boys after Jesus's birth?", answer: "Herod", variants: ["King Herod", "Herod"] },
  { category: "Bible", topic: "Bible", prompt: "Which Roman emperor's census brought Mary and Joseph to Bethlehem?", answer: "Caesar Augustus", variants: ["Augustus", "Caesar Augustus"] },
  { category: "Bible", topic: "Bible", prompt: "To which country did Mary and Joseph flee to escape Herod?", answer: "Egypt", variants: ["Egypt"] },
  { category: "Bible", topic: "Bible", prompt: "The name 'Emmanuel' means what?", answer: "God with us", variants: ["God with us"] },
  { category: "Bible", topic: "Bible", prompt: "The nativity story is told in detail in which two Gospels?", answer: "Matthew and Luke", variants: ["Matthew and Luke", "Luke and Matthew"] },
  { category: "Bible", topic: "Bible", prompt: "Who was the mother of John the Baptist, a relative of Mary?", answer: "Elizabeth", variants: ["Elizabeth"] },
  { category: "Bible", topic: "Bible", prompt: "What title, meaning 'anointed one', is given to Jesus?", answer: "Messiah", variants: ["Messiah", "Christ"] },
  { category: "Bible", topic: "Bible", prompt: "In the carol, the 'Little Town' that is 'still' is which town?", answer: "Bethlehem", variants: ["Bethlehem"] },

  // ===================== CHRISTMAS MOVIES =====================
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In Home Alone, which city do the McCallisters fly to, leaving Kevin behind?", answer: "Paris", variants: ["Paris"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "Who played Kevin McCallister in Home Alone?", answer: "Macaulay Culkin", variants: ["Macaulay Culkin", "Culkin"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In Elf, what are Buddy's four main food groups?", answer: "Candy, candy canes, candy corn, and syrup", variants: ["candy candy canes candy corn and syrup"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In A Christmas Story, what gift does Ralphie desperately want?", answer: "A Red Ryder BB gun", variants: ["a BB gun", "Red Ryder BB gun", "bb gun"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In Rudolph the Red-Nosed Reindeer, what job does the elf Hermey want?", answer: "Dentist", variants: ["a dentist", "dentist"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In It's a Wonderful Life, what happens every time a bell rings?", answer: "An angel gets its wings", variants: ["an angel gets its wings"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In How the Grinch Stole Christmas, what is the name of the Grinch's dog?", answer: "Max", variants: ["Max"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In The Polar Express, what is the train's destination?", answer: "The North Pole", variants: ["North Pole"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In National Lampoon's Christmas Vacation, what is the family's last name?", answer: "Griswold", variants: ["Griswold"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In The Santa Clause, what is Tim Allen's character's last name (Scott ___)?", answer: "Calvin", variants: ["Calvin"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In Miracle on 34th Street, which department store does Kris Kringle work for?", answer: "Macy's", variants: ["Macy's", "Macys"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "What do the Home Alone burglars Harry and Marv call themselves?", answer: "The Wet Bandits", variants: ["Wet Bandits"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In Frozen, what does Olaf dream about experiencing?", answer: "Summer", variants: ["summer"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "In Elf, what is the name of Buddy's human father?", answer: "Walter", variants: ["Walter", "Walter Hobbs"] },
  { category: "Christmas Movies", topic: "Christmas Movies", prompt: "What 2003 film features Billy Bob Thornton as a department-store Santa and con man?", answer: "Bad Santa", variants: ["Bad Santa"] },

  // ===================== CHRISTMAS SONGS =====================
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "'Chestnuts roasting on an open fire' opens which song?", answer: "The Christmas Song", variants: ["The Christmas Song", "Chestnuts Roasting on an Open Fire"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "In 'The Twelve Days of Christmas,' what is given on the first day?", answer: "A partridge in a pear tree", variants: ["partridge in a pear tree", "a partridge in a pear tree"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "Bing Crosby dreams of a what kind of Christmas?", answer: "White Christmas", variants: ["white", "a white christmas"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "What is the full title of Mariah Carey's 1994 holiday hit, 'All I Want for Christmas Is ___'?", answer: "You", variants: ["You", "All I Want for Christmas Is You"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "In 'Jingle Bells,' you ride in a one-horse open what?", answer: "Sleigh", variants: ["sleigh"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "'Grandma got run over by a ___.'", answer: "Reindeer", variants: ["reindeer", "a reindeer"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "What is Frosty the Snowman's nose made of?", answer: "A button", variants: ["button", "a button"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "'Silent night, holy night, all is calm, all is ___.'", answer: "Bright", variants: ["bright"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "'Deck the halls with boughs of ___.'", answer: "Holly", variants: ["holly"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "In 'Let It Snow,' the weather outside is described as being what?", answer: "Frightful", variants: ["frightful"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "Who recorded the Spanish-English hit 'Feliz Navidad'?", answer: "José Feliciano", variants: ["Jose Feliciano", "Feliciano"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "Which singer recorded 'Rockin' Around the Christmas Tree' in 1958?", answer: "Brenda Lee", variants: ["Brenda Lee"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "What makes Rudolph the reindeer stand out?", answer: "His shiny red nose", variants: ["red nose", "his nose", "shiny nose"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "'O come all ye faithful, joyful and ___.'", answer: "Triumphant", variants: ["triumphant"] },
  { category: "Christmas Songs", topic: "Christmas Songs", prompt: "In 'Santa Claus Is Comin' to Town,' he's making a list and checking it how many times?", answer: "Twice", variants: ["twice", "two times"] },
];
