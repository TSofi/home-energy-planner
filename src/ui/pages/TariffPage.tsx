import type { Project } from "../../engine";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField } from "../components/fields";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
}

export function TariffPage({ project, dispatch }: Props) {
  return (
    <div className="page">
      <section className="card narrow">
        <h2>Electricity price</h2>
        <p className="muted">A flat price: every kWh costs the same, at any time of day.</p>
        <NumberField
          label="Price per kWh"
          info="kWh"
          unit={project.tariff.currency}
          value={project.tariff.pricePerKWh}
          min={0}
          step={0.01}
          onChange={(pricePerKWh) => dispatch({ type: "setPrice", pricePerKWh })}
        />
        <p className="muted small">Prices of gas, wood and other fuels are in the House tab, under “Where does your energy come from?”.</p>
        <p className="muted small">Look for the price per kWh on your electricity bill, including taxes and network fees.</p>
      </section>
    </div>
  );
}
