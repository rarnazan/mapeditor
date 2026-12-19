# Point edge-tts at the sandbox proxy CA bundle (verification stays ON).
try:
    import ssl, edge_tts.communicate as _c
    _c.SSL_CTX = ssl.create_default_context(cafile="/root/.ccr/ca-bundle.crt")
except Exception:
    pass
