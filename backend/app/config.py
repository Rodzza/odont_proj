"""Configuração por variáveis de ambiente (nunca coloque segredos no código)."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "DentFlow"
    database_url: str = "sqlite:///./odonto.db"
    # Obrigatória em produção. Em desenvolvimento, sem ela o servidor recusa subir (ver main.py).
    secret_key: str = ""
    token_minutes: int = 12 * 60
    # Endereço(s) do frontend, separados por vírgula, para o CORS.
    frontend_url: str = "http://localhost:5173"
    ambiente: str = "dev"  # dev | prod
    # Atrás de um proxy confiável (ex.: Render), lê o IP real do X-Forwarded-For para o limite de
    # tentativas de login. Ligado sozinho em produção; em dev não há proxy.
    confiar_proxy: bool | None = None
    # Pasta dos anexos (raio-X, fotos). Fora da pasta pública; só a API lê.
    pasta_anexos: str = "./anexos"
    anexo_max_mb: int = 10

    @property
    def origens(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.frontend_url.split(",") if o.strip()]

    @property
    def atras_de_proxy(self) -> bool:
        return self.ambiente == "prod" if self.confiar_proxy is None else self.confiar_proxy


@lru_cache
def settings() -> Settings:
    return Settings()
