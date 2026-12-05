export interface CityOption {
	name: string;
}

export interface StateOption {
	name: string;
	cities: CityOption[];
}

export interface CountryOption {
	code: string;
	name: string;
	states: StateOption[];
}

export const LOCATION_CATALOG: CountryOption[] = [
	{
		code: "ES",
		name: "España",
		states: [
			{ name: "Madrid", cities: [{ name: "Madrid" }, { name: "Alcalá de Henares" }, { name: "Getafe" }] },
			{ name: "Cataluña", cities: [{ name: "Barcelona" }, { name: "Girona" }, { name: "Tarragona" }] },
			{ name: "Andalucía", cities: [{ name: "Sevilla" }, { name: "Málaga" }, { name: "Granada" }] },
		],
	},
	{
		code: "MX",
		name: "México",
		states: [
			{ name: "Ciudad de México", cities: [{ name: "CDMX" }] },
			{ name: "Jalisco", cities: [{ name: "Guadalajara" }, { name: "Zapopan" }, { name: "Puerto Vallarta" }] },
			{ name: "Nuevo León", cities: [{ name: "Monterrey" }, { name: "San Pedro Garza García" }] },
		],
	},
	{
		code: "CO",
		name: "Colombia",
		states: [
			{ name: "Cundinamarca", cities: [{ name: "Bogotá" }, { name: "Chía" }] },
			{ name: "Antioquia", cities: [{ name: "Medellín" }, { name: "Envigado" }] },
			{ name: "Valle del Cauca", cities: [{ name: "Cali" }, { name: "Palmira" }] },
		],
	},
	{
		code: "US",
		name: "United States",
		states: [
			{ name: "California", cities: [{ name: "San Francisco" }, { name: "Los Angeles" }, { name: "San Diego" }] },
			{ name: "New York", cities: [{ name: "New York City" }, { name: "Buffalo" }] },
			{ name: "Texas", cities: [{ name: "Austin" }, { name: "Dallas" }, { name: "Houston" }] },
		],
	},
];
