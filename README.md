# CFG Derivation & Parse Tree Visualizer

An interactive web tool to visualize leftmost and rightmost derivations and parse trees for Context-Free Grammars (CFG). Perfect for students studying formal languages, compilers, and automata theory.

## 🌟 Features

- **Interactive Parse Trees**: Generate and explore parse trees dynamically using D3.js. Click on nodes to highlight subtrees and view the exact derivation rules applied.
- **Step-by-Step Derivations**: View detailed, step-by-step leftmost and rightmost derivations of strings from a given grammar.
- **Custom Grammars**: Write your own context-free grammars. Supports non-terminals, terminals, and epsilon/empty productions (`ε`, `eps`).
- **Pre-loaded Examples**: Jump right in with classic examples like Balanced Strings, Arithmetic Expressions, Palindromes, and more.
- **Modern UI**: A clean, responsive design featuring a sophisticated light theme for academic and professional use.

## 🚀 How to Use

1. **Enter Grammar**: Input your Context-Free Grammar rules in the provided text area. Use the format `S → aSb | ε` or `S -> aSb | eps`. Capital letters denote non-terminals.
2. **Choose Mode**: Select whether you want a **Leftmost** or **Rightmost** derivation.
3. **Target String**: Enter the string you want to derive from the grammar.
4. **Visualize**: Click "Derive" (or press Enter) to see the step-by-step derivation process and the generated parse tree.
5. **Explore**: Interact with the parse tree by hovering or clicking on nodes to understand the hierarchical structure of the derivation.

## 🛠️ Built With

- **HTML5 & CSS3** for the structure and modern styling.
- **Vanilla JavaScript** (ES6+) for the core parsing and state-space search/derivation engine.
- **[D3.js](https://d3js.org/)** for rendering elegant, interactive SVG parse trees with zoom and pan support.
- **Google Fonts** (Inter, Playfair Display, JetBrains Mono) for beautiful typography.

## 📂 Project Structure

- `index.html` - The main application layout, UI layout, and educational content.
- `app.js` - Contains the grammar tokenizer, backtracking derivation engine, and D3 tree rendering logic.
- `style.css` - Custom styling, UI theme variables, and responsive layout rules.
- `visualizer.html` - An alternative/dedicated view for the visualizer.

## 🏃 Getting Started

No installation, dependencies, or build steps required! 
Simply open `index.html` in any modern web browser to start using the visualizer immediately.
