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
    # Onde guardar os anexos (raio-X, fotos): "disco" (dev/teste) ou "supabase" (bucket privado em prod).
    armazenamento: str = "disco"
    # Pasta dos anexos quando armazenamento="disco". Fora da pasta pública; só a API lê.
    pasta_anexos: str = "./anexos"
    anexo_max_mb: int = 10
    # Stripe (pagamento das assinaturas). Sem a chave, a tela de planos aparece mas não cobra.
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    # Ids dos preços mensais criados no painel da Stripe (price_...).
    stripe_price_essencial: str = ""
    stripe_price_profissional: str = ""
    stripe_price_clinica: str = ""
    # Bucket privado do Supabase Storage (quando armazenamento="supabase").
    supabase_url: str = ""  # ex.: https://zzhxfsibznlznehaydsj.supabase.co
    supabase_bucket: str = "anexos"
    supabase_service_key: str = ""  # service_role; SÓ no servidor (Render), nunca no frontend
    # IA (Claude). Sem a chave, as funções de IA respondem 503 e o resto do sistema segue normal.
    anthropic_api_key: str = ""
    ia_modelo: str = "claude-sonnet-5-5"        # resumo, chat, leitura de anexos, secretária
    ia_modelo_rapido: str = "claude-haiku-5-5"  # triagem
    # Busca entre pacientes (embeddings da Voyage AI + pgvector). Sem a chave, fica desligada.
    voyage_api_key: str = ""
    voyage_modelo: str = "voyage-3.5"
    # Limite de custo: chamadas de IA por consultório a cada 24 h (triagem, chat, resumo, leitura, busca, secretária).
    ia_limite_diario: int = 150

    # Teto geral de requisições por IP por minuto, em toda a API (0 desliga). Uma tela do sistema faz
    # poucas chamadas; 240/min só pega robô. O Cloudflare pode ter um teto próprio na frente.
    limite_por_minuto: int = 240
    # Segredo que o Cloudflare manda no cabeçalho X-DentFlow-Origem (ver README). Vazio = desligado.
    # Ligado, quem chamar direto o endereço .onrender.com (pulando o Cloudflare) leva 403.
    segredo_origem: str = ""

    @property
    def origens(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.frontend_url.split(",") if o.strip()]

    @property
    def atras_de_proxy(self) -> bool:
        return self.ambiente == "prod" if self.confiar_proxy is None else self.confiar_proxy


@lru_cache
def settings() -> Settings:
    return Settings()
