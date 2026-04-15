// Mock parts of app.js
const fs = require('fs');
const content = fs.readFileSync('/home/ranbir/Desktop/Projects/Tafl_project/app.js', 'utf8');
// Extract parseGrammar and tokenise
const parseGrammarRegex = /function parseGrammar[\s\S]*?(?=\/\* ──)/;
const parseGrammarCode = content.match(parseGrammarRegex)[0];
// ... we can just run the logic manually to test.
