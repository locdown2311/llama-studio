// Sapata para cantoneira. Medidas externas do metal, em mm.
aba_curta = 34;
aba_longa = 55; // Estimativa: conferir na cantoneira.
espessura = 2;
raio_externo_dobra = 4;

// Dimensoes da sapata, em mm.
folga_por_lado = 0.35;
parede = 2.4;
base = 4;
profundidade_encaixe = 15;

$fn = 64;
r = raio_externo_dobra;
assert(r > espessura && min(aba_curta, aba_longa) > r);
assert(min(espessura, parede, base, profundidade_encaixe) > 0 && folga_por_lado >= 0);

// Secao da chapa com duas abas tangentes ao quarto de anel da dobra.
module cantoneira() {
    union() {
        translate([r, 0]) square([aba_curta-r, espessura]);
        translate([0, r]) square([espessura, aba_longa-r]);
        intersection() {
            square([r,r]);
            translate([r,r]) difference() {
                circle(r=r);
                circle(r=r-espessura);
            }
        }
    }
}

// Fundo fechado no plano de impressao, encaixe aberto para cima.
difference() {
    linear_extrude(base + profundidade_encaixe)
        offset(r=parede + folga_por_lado) cantoneira();
    translate([0,0,base])
        linear_extrude(profundidade_encaixe + 0.1)
            offset(r=folga_por_lado) cantoneira();
}
