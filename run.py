from waitress import serve

from app import create_app

if __name__ == "__main__":
    app = create_app()
    print(f"Pharmacy POS is running. Open http://localhost:8000 on this PC. Data: {app.config['DATA_DIR']}")
    serve(app, host="0.0.0.0", port=8000, threads=6)
