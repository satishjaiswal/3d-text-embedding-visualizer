# Text Embedding Visualizer

A powerful web-based tool for visualizing and exploring text embeddings in 2D and 3D space. This application allows you to upload documents, generate embeddings, perform clustering, and interactively explore the semantic relationships between text chunks.

<img width="1322" height="738" alt="image" src="https://github.com/user-attachments/assets/75f4ad19-5b8a-48a7-99b0-71ab9e40a368" />


## Features

- **Document Processing**: Upload and process various document formats (PDF, text files)
- **Text Embedding**: Generate high-quality embeddings using sentence transformers
- **Dimensionality Reduction**: Reduce embeddings to 2D/3D using UMAP for visualization
- **Clustering**: Automatic clustering of similar text chunks
- **Interactive Visualization**: 3D scatter plots with zoom, pan, and rotation capabilities
- **Semantic Search**: Find similar text chunks using vector similarity search
- **Web Interface**: Clean, responsive web interface for easy interaction

## Technology Stack

- **Backend**: Python with FastAPI
- **Embeddings**: Sentence Transformers (all-MiniLM-L6-v2)
- **Vector Search**: FAISS for efficient similarity search
- **Dimensionality Reduction**: UMAP
- **Clustering**: Scikit-learn clustering algorithms
- **Frontend**: HTML, CSS, JavaScript with Three.js for 3D visualization
- **Containerization**: Docker support

## Installation

### Prerequisites

- Python 3.8+
- pip
- (Optional) Docker

### Local Setup

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd text_embedding_visualizer
   ```

2. **Create a virtual environment**
   ```bash
   python -m venv venv
   source venv/bin/activate  # On Windows: venv\Scripts\activate
   ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Run the application**
   ```bash
   python app/main.py
   ```

5. **Open your browser**
   Navigate to `http://localhost:8000`

### Docker Setup

1. **Build the Docker image**
   ```bash
   docker build -t text-embedding-visualizer .
   ```

2. **Run the container**
   ```bash
   docker run -p 8000:8000 text-embedding-visualizer
   ```

3. **Access the application**
   Open `http://localhost:8000` in your browser

## Usage

### 1. Upload Documents
- Use the web interface to upload text files or PDFs
- The system will automatically chunk the documents into manageable pieces

### 2. Generate Embeddings
- Click "Process Documents" to generate embeddings for all text chunks
- The system uses sentence transformers to create high-quality semantic embeddings

### 3. Visualize
- View your embeddings in an interactive 3D scatter plot
- Each point represents a text chunk
- Colors indicate different clusters or document sources

### 4. Explore
- Click on points to see the original text
- Use the search functionality to find similar content
- Zoom, pan, and rotate the 3D visualization

### 5. Analyze Clusters
- Automatic clustering groups similar content together
- Explore cluster characteristics and themes

## Project Structure

```
text_embedding_visualizer/
├── app/                    # Main application code
│   ├── main.py            # FastAPI application entry point
│   ├── embeddings.py      # Embedding generation logic
│   ├── cluster.py         # Clustering algorithms
│   ├── storage.py         # Data persistence layer
│   ├── ingest.py          # Document processing
│   └── index.py           # Search and indexing
├── static/                # Frontend assets
│   ├── index.html         # Main web interface
│   ├── app.js             # Frontend JavaScript
│   ├── styles.css         # Styling
│   └── libs/              # Third-party libraries
├── data/                  # Processed data storage
├── models/                # Downloaded model files
├── scripts/               # Utility scripts
├── requirements.txt       # Python dependencies
├── Dockerfile            # Docker configuration
└── README.md             # This file
```

## API Endpoints

- `GET /` - Main web interface
- `POST /upload` - Upload documents
- `POST /process` - Generate embeddings and clusters
- `GET /visualize` - Get visualization data
- `POST /search` - Semantic search
- `GET /clusters` - Get cluster information

## Configuration

The application can be configured through environment variables:

- `EMBEDDING_MODEL` - Sentence transformer model to use (default: all-MiniLM-L6-v2)
- `CHUNK_SIZE` - Text chunk size for processing (default: 512)
- `UMAP_COMPONENTS` - Number of UMAP dimensions (default: 3)
- `CLUSTER_METHOD` - Clustering algorithm (default: kmeans)

## Dependencies

Key Python packages:
- `fastapi` - Web framework
- `sentence-transformers` - Text embeddings
- `faiss-cpu` - Vector similarity search
- `umap-learn` - Dimensionality reduction
- `scikit-learn` - Clustering and ML utilities
- `numpy` - Numerical computing
- `pandas` - Data manipulation

## Development

### Setting up Development Environment

1. **Install development dependencies**
   ```bash
   pip install -r requirements.txt
   pip install pytest black flake8
   ```

2. **Run tests**
   ```bash
   pytest
   ```

3. **Format code**
   ```bash
   black app/
   ```

4. **Lint code**
   ```bash
   flake8 app/
   ```

### Development Scripts

Use the provided development script for easy setup:
```bash
./scripts/dev_venv.sh
```

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Acknowledgments

- [Sentence Transformers](https://www.sbert.net/) for embedding models
- [FAISS](https://github.com/facebookresearch/faiss) for efficient similarity search
- [UMAP](https://umap-learn.readthedocs.io/) for dimensionality reduction
- [Three.js](https://threejs.org/) for 3D visualization

## Troubleshooting

### Common Issues

1. **Memory Issues**: Large documents may require more RAM. Consider processing smaller chunks or using a machine with more memory.

2. **Model Download**: First run may take time to download the embedding model. Subsequent runs will be faster.

3. **Port Conflicts**: If port 8000 is in use, modify the port in `app/main.py` or use Docker port mapping.

### Support

For issues and questions, please open an issue on the GitHub repository.
