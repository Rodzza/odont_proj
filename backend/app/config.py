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
    # Pasta dos anexos (raio-X, fotos). Fora da pasta pública; só a API lê.
    pasta_anexos: str = "./anexos"
    anexo_max_mb: int = 10
    # Stripe (pagamento das assinaturas). Sem a chave, a tela de planos aparece mas não cobra.
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    # Ids dos preços mensais criados no painel da Stripe (price_...).
    stripe_price_essencial: str = ""
    stripe_price_profissional: str = ""
    stripe_price_clinica: str = ""

    @property
    def origens(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.frontend_url.split(",") if o.strip()]


@lru_cache
def settings() -> Settings:
    return Settings()
