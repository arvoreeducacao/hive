export const MODEL_MANIFEST = {
  "version": 1,
  "updatedAt": "2026-12-21T19:30:00Z",
  "providers": {
    "claude": {
      "models": [
        {
          "slug": "claude-opus-5-6",
          "name": "Claude Opus 5.6",
          "status": "current",
          "aliases": [
            "opus",
            "opus-5.6",
            "claude-opus-5.6"
          ]
        },
        {
          "slug": "claude-sonnet-5-6",
          "name": "Claude Sonnet 5.6",
          "status": "current",
          "aliases": [
            "sonnet",
            "sonnet-5.6",
            "claude-sonnet-5.6"
          ]
        },
        {
          "slug": "claude-opus-5-5",
          "name": "Claude Opus 5.5",
          "status": "current",
          "aliases": [
            "opus-5.5",
            "claude-opus-5.5"
          ],
          "minVersion": "2.1.280"
        },
        {
          "slug": "claude-sonnet-5-5",
          "name": "Claude Sonnet 5.5",
          "status": "current",
          "aliases": [
            "sonnet-5.5",
            "claude-sonnet-5.5"
          ],
          "minVersion": "2.1.284"
        },
        {
          "slug": "claude-fable-5-2",
          "name": "Claude Fable 5.2",
          "status": "current",
          "aliases": [
            "fable",
            "fable-5.2",
            "claude-fable-5.2"
          ],
          "minVersion": "2.1.321"
        },
        {
          "slug": "claude-fable-5-1",
          "name": "Claude Fable 5.1",
          "status": "legacy",
          "aliases": [
            "fable-5.1",
            "claude-fable-5.1"
          ],
          "minVersion": "2.1.257"
        },
        {
          "slug": "claude-fable-5",
          "name": "Claude Fable 5",
          "status": "legacy",
          "minVersion": "2.1.169"
        },
        {
          "slug": "claude-opus-5",
          "name": "Claude Opus 5",
          "status": "legacy",
          "aliases": [
            "opus-5",
            "claude-opus-5.0",
            "claude-opus-5-0"
          ],
          "minVersion": "2.1.219"
        },
        {
          "slug": "claude-opus-4-8",
          "name": "Claude Opus 4.8",
          "status": "legacy",
          "aliases": [
            "opus-4.8",
            "claude-opus-4.8"
          ],
          "minVersion": "2.1.154"
        },
        {
          "slug": "claude-opus-4-7",
          "name": "Claude Opus 4.7",
          "status": "legacy",
          "aliases": [
            "opus-4.7",
            "claude-opus-4.7"
          ],
          "minVersion": "2.1.111"
        },
        {
          "slug": "claude-opus-4-6",
          "name": "Claude Opus 4.6",
          "status": "legacy",
          "aliases": [
            "opus-4.6",
            "claude-opus-4.6",
            "claude-opus-4-6-20251117"
          ]
        },
        {
          "slug": "claude-opus-4-5",
          "name": "Claude Opus 4.5",
          "status": "legacy"
        },
        {
          "slug": "claude-sonnet-5",
          "name": "Claude Sonnet 5",
          "status": "legacy",
          "aliases": [
            "sonnet-5",
            "claude-sonnet-5.0",
            "claude-sonnet-5-0"
          ]
        },
        {
          "slug": "claude-sonnet-4-6",
          "name": "Claude Sonnet 4.6",
          "status": "legacy",
          "aliases": [
            "sonnet-4.6",
            "claude-sonnet-4.6",
            "claude-sonnet-4-6-20251117"
          ]
        },
        {
          "slug": "claude-haiku-5-5",
          "name": "Claude Haiku 5.5",
          "status": "current",
          "aliases": [
            "haiku",
            "haiku-5.5",
            "claude-haiku-5.5"
          ],
          "releasedAt": "2026-10-07",
          "minVersion": "2.1.293"
        },
        {
          "slug": "claude-haiku-4-5",
          "name": "Claude Haiku 4.5",
          "status": "legacy",
          "aliases": [
            "haiku-4.5",
            "claude-haiku-4.5",
            "claude-haiku-4-5-20251001"
          ]
        }
      ]
    },
    "codex": {
      "models": [
        {
          "slug": "gpt-6.3-astra",
          "name": "GPT-6.3 Astra",
          "status": "current",
          "minVersion": "0.177.3"
        },
        {
          "slug": "gpt-6.2-sol",
          "name": "GPT-6.2 Sol",
          "status": "current"
        },
        {
          "slug": "gpt-6.1-terra",
          "name": "GPT-6.1 Terra",
          "status": "current"
        },
        {
          "slug": "gpt-6-luna",
          "name": "GPT-6 Luna",
          "status": "current",
          "minVersion": "0.155.0"
        },
        {
          "slug": "gpt-6.2-astra",
          "name": "GPT-6.2 Astra",
          "status": "legacy"
        },
        {
          "slug": "gpt-6.1-sol",
          "name": "GPT-6.1 Sol",
          "status": "legacy",
          "minVersion": "0.153.0"
        },
        {
          "slug": "gpt-6-astra",
          "name": "GPT-6 Astra",
          "status": "legacy",
          "minVersion": "0.153.0"
        },
        {
          "slug": "gpt-6-sol",
          "name": "GPT-6 Sol",
          "status": "legacy"
        },
        {
          "slug": "gpt-5.6-sol",
          "name": "GPT-5.6 Sol",
          "status": "legacy"
        },
        {
          "slug": "gpt-5.6-terra",
          "name": "GPT-5.6 Terra",
          "status": "legacy"
        },
        {
          "slug": "gpt-5.6-luna",
          "name": "GPT-5.6 Luna",
          "status": "legacy"
        },
        {
          "slug": "gpt-5.5",
          "name": "GPT-5.5",
          "status": "legacy"
        },
        {
          "slug": "gpt-5.4-mini",
          "name": "GPT-5.4 Mini",
          "status": "legacy"
        },
        {
          "slug": "gpt-5.3-codex-spark",
          "name": "GPT-5.3 Codex Spark",
          "status": "legacy"
        }
      ],
      "defaultModel": "gpt-6.3-astra"
    },
    "antigravity": {
      "models": [
        {
          "slug": "gemini-4-carbon",
          "name": "Gemini 4 Carbon",
          "status": "current",
          "releasedAt": "2026-11-10"
        },
        {
          "slug": "gemini-4-argon",
          "name": "Gemini 4 Argon",
          "status": "current"
        },
        {
          "slug": "gemini-3.8-flash",
          "name": "Gemini 3.8 Flash",
          "status": "current"
        },
        {
          "slug": "gemini-3.8-flash-high",
          "name": "Gemini 3.8 Flash (High)",
          "status": "current"
        },
        {
          "slug": "gemini-3.8-flash-medium",
          "name": "Gemini 3.8 Flash (Medium)",
          "status": "current"
        },
        {
          "slug": "gemini-3.8-flash-low",
          "name": "Gemini 3.8 Flash (Low)",
          "status": "current"
        },
        {
          "slug": "gemini-3.7-flash-high",
          "name": "Gemini 3.7 Flash (High)",
          "status": "legacy"
        },
        {
          "slug": "gemini-3.7-flash-medium",
          "name": "Gemini 3.7 Flash (Medium)",
          "status": "legacy"
        },
        {
          "slug": "gemini-3.7-flash-low",
          "name": "Gemini 3.7 Flash (Low)",
          "status": "legacy"
        },
        {
          "slug": "gemini-3.6-flash-high",
          "name": "Gemini 3.6 Flash (High)",
          "status": "legacy"
        },
        {
          "slug": "gemini-3.6-flash-medium",
          "name": "Gemini 3.6 Flash (Medium)",
          "status": "legacy"
        },
        {
          "slug": "gemini-3.6-flash-low",
          "name": "Gemini 3.6 Flash (Low)",
          "status": "legacy"
        },
        {
          "slug": "gemini-pro-agent",
          "name": "Gemini 3.1 Pro (High)",
          "status": "legacy"
        },
        {
          "slug": "gemini-3.1-pro-low",
          "name": "Gemini 3.1 Pro (Low)",
          "status": "legacy"
        }
      ],
      "defaultModel": "gemini-3.8-flash-high"
    }
  }
};
