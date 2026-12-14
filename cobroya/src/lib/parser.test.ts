import test from "node:test";
import assert from "node:assert/strict";
import { parseBankNotice } from "./parser";

test("interpreta los formatos de aviso de los cuatro bancos simulados", () => {
  assert.deepEqual(parseBankNotice("Banco Andino", "Has recibido Bs 25,50 de JUAN PEREZ por QR. Ref 004512"), {
    amount: 25.5, sender: "JUAN PEREZ", time: "",
  });
  assert.deepEqual(parseBankNotice("Banco del Valle", "Abono QR +25.50 BOB | Origen: Maria L. | 14:32"), {
    amount: 25.5, sender: "Maria L.", time: "14:32",
  });
  assert.deepEqual(parseBankNotice("Mi Banco Digital", "Pago QR recibido: Ana R. envió Bs 12.00 a las 09:15"), {
    amount: 12, sender: "Ana R.", time: "09:15",
  });
  assert.deepEqual(parseBankNotice("Banco Altiplano", "Crédito QR Bs 8,75 | De: Luis M. | Hora: 11:20"), {
    amount: 8.75, sender: "Luis M.", time: "11:20",
  });
});

test("devuelve null para avisos con formato desconocido", () => {
  assert.equal(parseBankNotice("Banco Andino", "Transferencia completada. ¡Gracias!"), null);
});
