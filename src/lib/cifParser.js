export function parseCIF(text) {
  const get = (key) => {
    const m = text.match(new RegExp(`_${key}\\s+([^\\s#]+)`))
    return m ? m[1].replace(/[?']/g, '').trim() : null
  }
  return {
    formula:       get('chemical_formula_sum') || get('chemical_formula_moiety'),
    weight:        get('chemical_formula_weight'),
    crystal_system:get('space_group_crystal_system'),
    space_group:   get('space_group_name_H-M_alt') || get('space_group_name_H-M_full'),
    a:             get('cell_length_a'),
    b:             get('cell_length_b'),
    c:             get('cell_length_c'),
    alpha:         get('cell_angle_alpha'),
    beta:          get('cell_angle_beta'),
    gamma:         get('cell_angle_gamma'),
    volume:        get('cell_volume'),
    Z:             get('cell_formula_units_Z'),
    temperature:   get('cell_measurement_temperature'),
    R1:            get('refine_ls_R_factor_gt') || get('refine_ls_R_factor_all'),
    wR2:           get('refine_ls_wR_factor_ref'),
    mu:            get('exptl_absorpt_coefficient_mu'),
    dcalc:         get('exptl_crystal_density_diffrn'),
    color:         get('exptl_crystal_colour'),
    shape:         get('exptl_crystal_description'),
  }
}
