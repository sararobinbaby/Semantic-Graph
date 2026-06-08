# Graph Editor - Electron Application

A modern, feature-rich semantic graph editor built with Electron.js, featuring a beautiful dark/light theme system, intuitive node-edge visualization, and comprehensive editing capabilities.

## Features

- **Node Management**: Create, edit, move, and delete nodes with long-press editing
- **Edge Connections**: Connect nodes with labeled edges
- **Multiple Modes**: Select/Move, Connect, Pan, and Zoom modes
- **Undo/Redo**: Full history management with keyboard shortcuts
- **Themes**: Beautiful dark and light themes with smooth transitions
- **File Operations**: Save/Open graphs in .gph format, export as PNG
- **Minimap**: Real-time miniature overview of your graph
- **View Mode**: Read-only mode for presentations
- **Zoom & Pan**: Flexible canvas navigation with mouse wheel zoom
- **Context Menus**: Right-click for quick actions
- **Keyboard Shortcuts**: Extensive keyboard support for power users

## Installation

1. Make sure you have Node.js installed (v14 or higher)

2. Install dependencies:
```bash
npm install
```

## Running the Application

Start the application in development mode:
```bash
npm start
```

## Project Structure

```
graph-editor/
├── main.js           # Electron main process
├── index.html        # Main UI structure
├── styles.css        # Modern styling with theme support
├── renderer.js       # Core graph logic (combine all 3 parts)
├── package.json      # Project dependencies
└── README.md         # This file
```

## Important Note: renderer.js Assembly

The `renderer.js` file has been provided in 3 parts. You need to combine them into a single file:

1. Create a file named `renderer.js`
2. Copy Part 1 content (Classes and App initialization)
3. Append Part 2 content (Event handlers and operations)
4. Append Part 3 content (Modals and rendering)

The parts are designed to be combined sequentially into one complete file.

## Keyboard Shortcuts

### General
- `Ctrl/Cmd + S` - Save graph
- `Ctrl/Cmd + I` - Import/Open graph
- `Ctrl/Cmd + E` - Toggle Edit/View mode
- `Ctrl/Cmd + Z` - Undo
- `Ctrl/Cmd + Y` - Redo
- `Ctrl/Cmd + Q` - Quit application

### View Controls
- `Ctrl/Cmd + +` - Zoom in
- `Ctrl/Cmd + -` - Zoom out
- `Ctrl/Cmd + 0` - Reset zoom
- `Ctrl/Cmd + P` - Pan mode
- `Ctrl/Cmd + T` - Toggle theme

### Mode Selection (Edit mode only)
- `S` - Select/Move mode
- `C` - Connect nodes mode
- `Delete` - Delete selected node

## Usage Instructions

### Edit Mode

1. **Create Nodes**: Left-click on empty canvas space
2. **Move Nodes**: Click and drag nodes
3. **Edit Nodes**: Long-press (hold) on a node to edit title and content
4. **Connect Nodes**: 
   - Switch to "Connect Nodes" mode
   - Click first node (start)
   - Click second node (end)
5. **Context Menu**: Right-click nodes or edges for quick actions
6. **Delete**: Select a node and press Delete, or use context menu

### View Mode

- Click nodes to view their content in a read-only modal
- Perfect for presentations or reviewing graphs

### Pan and Zoom

- **Pan**: Use Pan mode and drag to move the entire canvas
- **Zoom**: Use Zoom mode and scroll mouse wheel, or use Ctrl + +/-

## File Formats

- **Graph Files**: `.gph` (JSON format with metadata)
- **Export**: PNG images of your graph

## Themes

Toggle between Dark and Light themes:
- Use the theme switch in the sidebar
- Or press `Ctrl/Cmd + T`

Both themes are fully optimized for extended use with proper contrast and modern design.

## Building for Production

To package the application for distribution:

```bash
# Install electron-builder (if not already installed)
npm install --save-dev electron-builder

# Add to package.json scripts:
"build": "electron-builder"

# Then run:
npm run build
```

## Technical Details

- **Framework**: Electron.js
- **Rendering**: HTML5 Canvas for high-performance graph visualization
- **Styling**: Modern CSS with CSS variables for theming
- **State Management**: History-based undo/redo system
- **File I/O**: Node.js fs module for file operations

## Tips

1. **Long-press duration**: Hold a node for 600ms to trigger edit mode
2. **Drag threshold**: Move 5+ pixels to distinguish drag from click
3. **History limit**: Last 50 states are stored for undo/redo
4. **Zoom range**: 0.5x to 2.5x magnification
5. **Auto-save reminder**: Unsaved changes are marked with * in title

## Troubleshooting

**Application won't start:**
- Ensure Node.js is installed
- Run `npm install` to install dependencies
- Check console for error messages

**Slow performance with many nodes:**
- Try resetting zoom to 1.0x
- Consider splitting into multiple smaller graphs

**Theme not applying:**
- Refresh the application (Ctrl/Cmd + R in dev mode)
- Check browser console for CSS errors

## Future Enhancements

Potential features for future versions:
- Graph layouts (force-directed, hierarchical)
- Search and filter nodes
- Export to various formats (SVG, PDF)
- Collaborative editing
- Custom node colors and styles
- Graph templates

## License

MIT License - Feel free to use and modify for your projects!

## Contributing

Contributions are welcome! Please feel free to submit issues or pull requests.

---

Enjoy building your semantic graphs! 🎨📊