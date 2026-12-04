import { consultarDisponibilidade } from "../../services/DisponibilidadeService.js";

export function criarDisponibilidadeCache() {
    const cache = new Map();

    return function obterDisponibilidade(sessaoId, setorId) {
        const chave = `${sessaoId}:${setorId ?? "todos"}`;

        if (!cache.has(chave)) {
            cache.set(chave, consultarDisponibilidade({
                sessaoId,
                setorId
            }));
        }

        return cache.get(chave);
    };
}
